import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, it, vi } from 'vite-plus/test';

import { IndexFetchError } from '#remote/errors';
import { validateIndex } from '#remote/index-json';
import { IndexLoader } from '#remote/IndexLoader';

import type { IndexJson, PackageIndexEntry } from '#remote/index-json';
import type { Fetcher } from '#remote/IndexLoader';

const INDEX_URL = 'https://cdn.test/index.json';

const fixture: IndexJson = {
    schemaVersion: 1,
    updatedAt: '2026-06-02T00:00:00.000Z',
    pathTemplates: {
        stable: 'packages/{name}/releases/{version}/project.json',
        prerelease: 'packages/{name}/prerelease/{version}/project.json'
    },
    packages: {
        utils: {
            fullName: '@seedcord/utils',
            latest: '1.3.2',
            stable: {
                latest: '1.3.2',
                latestByMinor: { '0.2': '0.2.4' },
                latestByMajor: { '0': '0.2.4', '1': '1.3.2' }
            },
            prerelease: { latest: '2.0.0-alpha.1' }
        }
    }
};

function jsonResponse(body: unknown): Response {
    return new Response(JSON.stringify(body));
}

function okFetcher(body: unknown): Fetcher {
    return vi.fn(() => Promise.resolve(jsonResponse(body)));
}

describe('IndexLoader', () => {
    it('caches by default and re-fetches with force', async () => {
        const fetcher = okFetcher(fixture);
        const loader = new IndexLoader(INDEX_URL, fetcher);

        await loader.load();
        await loader.load();
        expect(fetcher).toHaveBeenCalledTimes(1);

        await loader.load(true);
        expect(fetcher).toHaveBeenCalledTimes(2);
    });

    it('throws IndexFetchError on a non-ok response', async () => {
        const loader = new IndexLoader(INDEX_URL, () =>
            Promise.resolve(new Response('nope', { status: HttpStatus.ServiceUnavailable }))
        );
        await expect(loader.load()).rejects.toBeInstanceOf(IndexFetchError);
    });

    it('throws IndexFetchError on a schema violation', async () => {
        const loader = new IndexLoader(INDEX_URL, okFetcher({ schemaVersion: 2 }));
        await expect(loader.load()).rejects.toBeInstanceOf(IndexFetchError);
    });

    it('removes folders the docs no longer document from the loaded index', async () => {
        // the engine never reads kit because it is published in R2 but absent from PACKAGE_OVERRIDES
        const withRemoved: IndexJson = {
            ...fixture,
            packages: {
                ...fixture.packages,
                kit: {
                    fullName: '@seedcord/kit',
                    latest: '0.2.0',
                    stable: { latest: '0.2.0', latestByMinor: {}, latestByMajor: {} },
                    prerelease: null
                }
            }
        };
        const loader = new IndexLoader(INDEX_URL, okFetcher(withRemoved));
        const index = await loader.load();

        expect(Object.keys(index.packages)).toEqual(['utils']);
        expect(loader.getEntry(index, 'kit')).toBeNull();
        expect(loader.listPackages(index)).toEqual([{ folder: 'utils', fullName: '@seedcord/utils' }]);
    });

    describe('resolveVersion', () => {
        const entry = fixture.packages.utils!;
        const loader = new IndexLoader(INDEX_URL, okFetcher(fixture));

        it('resolves latest and prerelease channel heads', () => {
            expect(loader.resolveVersion(entry, 'latest')).toEqual({ version: '1.3.2', channel: 'stable' });
            expect(loader.resolveVersion(entry, 'prerelease')).toEqual({
                version: '2.0.0-alpha.1',
                channel: 'prerelease'
            });
        });

        it("resolves 'latest' to a release candidate from the prerelease folder", () => {
            const candidate: PackageIndexEntry = { ...entry, latest: '2.0.0-alpha.1' };
            expect(loader.resolveVersion(candidate, 'latest')).toEqual({
                version: '2.0.0-alpha.1',
                channel: 'prerelease'
            });
        });

        it('resolves major (vN) and minor (0.x) lines', () => {
            expect(loader.resolveVersion(entry, 'v1')).toEqual({ version: '1.3.2', channel: 'stable' });
            expect(loader.resolveVersion(entry, '1')).toEqual({ version: '1.3.2', channel: 'stable' });
            expect(loader.resolveVersion(entry, '0.2')).toEqual({ version: '0.2.4', channel: 'stable' });
        });

        it('passes through a published line head and rejects unknowns', () => {
            expect(loader.resolveVersion(entry, '1.3.2')).toEqual({ version: '1.3.2', channel: 'stable' });
            expect(loader.resolveVersion(entry, '9.9.9')).toBeNull();
        });

        it('resolves a concrete prerelease head by its version string', () => {
            expect(loader.resolveVersion(entry, '2.0.0-alpha.1')).toEqual({
                version: '2.0.0-alpha.1',
                channel: 'prerelease'
            });
        });

        describe('0-stable (prerelease-only) package', () => {
            const prereleaseOnly: PackageIndexEntry = {
                fullName: '@seedcord/gateway',
                latest: '0.11.0-next.0',
                stable: null,
                prerelease: { latest: '0.11.0-next.0' }
            };
            const empty: PackageIndexEntry = {
                fullName: '@seedcord/empty',
                latest: null,
                stable: null,
                prerelease: null
            };

            it("resolves 'latest' to the prerelease head when the stable channel is missing", () => {
                expect(loader.resolveVersion(prereleaseOnly, 'latest')).toEqual({
                    version: '0.11.0-next.0',
                    channel: 'prerelease'
                });
            });

            it("'prerelease' and 'next' still resolve the prerelease head", () => {
                expect(loader.resolveVersion(prereleaseOnly, 'prerelease')).toEqual({
                    version: '0.11.0-next.0',
                    channel: 'prerelease'
                });
                expect(loader.resolveVersion(prereleaseOnly, 'next')).toEqual({
                    version: '0.11.0-next.0',
                    channel: 'prerelease'
                });
            });

            it("returns null for 'latest' only when both channels are empty", () => {
                expect(loader.resolveVersion(empty, 'latest')).toBeNull();
            });
        });
    });

    it('builds project URLs from the path templates relative to the index base', () => {
        const loader = new IndexLoader(INDEX_URL, okFetcher(fixture));

        expect(loader.buildProjectUrl(fixture, 'utils', '1.3.2', 'stable')).toBe(
            'https://cdn.test/packages/utils/releases/1.3.2/project.json'
        );
        expect(loader.buildProjectUrl(fixture, 'utils', '2.0.0-alpha.1', 'prerelease')).toBe(
            'https://cdn.test/packages/utils/prerelease/2.0.0-alpha.1/project.json'
        );
    });

    it('validateIndex round-trips a known-good index', () => {
        // eslint-disable-next-line unicorn/prefer-structured-clone -- tests the JSON wire round-trip the remote docs format uses
        expect(validateIndex(JSON.parse(JSON.stringify(fixture)))).toEqual(fixture);
    });
});
