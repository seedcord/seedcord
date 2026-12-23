import { buildIndex } from '@seedcord/docs-engine';
import { describe, expect, it } from 'vite-plus/test';

import { NpmRegistry } from '#src/docs/NpmRegistry';
import { buildUnionInputs, type EmittedEntry } from '#src/docs/union-inputs';

import type { IndexJson, PackageVersionsInput } from '@seedcord/docs-engine';

const UPDATED_AT = '2026-06-06T00:00:00.000Z';

// building the fixtures through buildIndex, which produces a real remote index, tests the round-trip
// the additive merge relies on: heads -> versions -> heads.
function remoteWith(...packages: PackageVersionsInput[]): IndexJson {
    return buildIndex(packages, { updatedAt: UPDATED_AT });
}

function union(
    remote: IndexJson | null,
    emitted: readonly EmittedEntry[],
    registry = new NpmRegistry(new Map())
): PackageVersionsInput[] {
    return buildUnionInputs(remote, emitted, registry);
}

function emit(
    folder: string,
    version: string,
    opts: {
        fullName?: string;
        entities?: EmittedEntry['entities'];
        description?: string;
        workspace?: string;
    } = {}
): EmittedEntry {
    return {
        folder,
        fullName: opts.fullName ?? folder,
        version,
        entities: opts.entities,
        description: opts.description,
        workspace: opts.workspace
    };
}

function versionSet(inputs: readonly PackageVersionsInput[], folder: string): Set<string> {
    return new Set(inputs.find((input) => input.folder === folder)?.versions ?? []);
}

describe('buildUnionInputs', () => {
    it('returns only the emitted versions when the remote index is missing (first publish)', () => {
        const inputs = union(null, [emit('seedcord', '0.11.0-next.0')]);

        expect(inputs).toHaveLength(1);
        expect(inputs[0]).toMatchObject({ folder: 'seedcord', fullName: 'seedcord', versions: ['0.11.0-next.0'] });
    });

    it('unions every remote line head with the newly emitted version, keeping every remote version', () => {
        const remote = remoteWith({ folder: 'seedcord', fullName: 'seedcord', versions: ['0.8.7', '0.9.4', '0.10.6'] });

        const inputs = union(remote, [emit('seedcord', '0.11.0-next.0')]);

        expect(versionSet(inputs, 'seedcord')).toEqual(new Set(['0.8.7', '0.9.4', '0.10.6', '0.11.0-next.0']));
    });

    it('round-trips: rebuilding the index from the union advances the head and keeps prior minors', () => {
        const remote = remoteWith({ folder: 'seedcord', fullName: 'seedcord', versions: ['0.8.7', '0.9.4', '0.10.6'] });

        const rebuilt = buildIndex(union(remote, [emit('seedcord', '0.10.7')]), { updatedAt: UPDATED_AT });

        expect(rebuilt.packages.seedcord?.stable?.latest).toBe('0.10.7');
        expect(rebuilt.packages.seedcord?.stable?.latestByMinor).toEqual({
            '0.8': '0.8.7',
            '0.9': '0.9.4',
            '0.10': '0.10.7'
        });
    });

    it('does not duplicate a version that is already a remote head (idempotent re-run)', () => {
        const remote = remoteWith({ folder: 'seedcord', fullName: 'seedcord', versions: ['0.10.6'] });

        const inputs = union(remote, [emit('seedcord', '0.10.6')]);

        expect(versionSet(inputs, 'seedcord')).toEqual(new Set(['0.10.6']));
    });

    it('advances the prerelease head while keeping the prior prerelease in the version set', () => {
        const remote = remoteWith({
            folder: 'seedcord',
            fullName: 'seedcord',
            versions: ['0.10.6', '0.11.0-next.0']
        });

        const inputs = union(remote, [emit('seedcord', '0.11.0-next.1')]);

        expect(versionSet(inputs, 'seedcord')).toEqual(new Set(['0.10.6', '0.11.0-next.0', '0.11.0-next.1']));

        const rebuilt = buildIndex(inputs, { updatedAt: UPDATED_AT });
        expect(rebuilt.packages.seedcord?.prerelease).toEqual({ latest: '0.11.0-next.1' });
        expect(rebuilt.packages.seedcord?.stable?.latest).toBe('0.10.6');
    });

    it('keeps the version /latest/ served when a newer prerelease replaces it as the prerelease head', () => {
        const registry = new NpmRegistry(
            new Map([['@seedcord/core', { deprecated: new Set<string>(), latestTag: '1.0.0-rc.0' }]])
        );
        const remote = buildIndex(union(null, [emit('core', '1.0.0-rc.0', { fullName: '@seedcord/core' })], registry), {
            updatedAt: UPDATED_AT
        });

        const inputs = union(remote, [emit('core', '1.1.0-next.0', { fullName: '@seedcord/core' })], registry);

        expect(versionSet(inputs, 'core')).toContain('1.0.0-rc.0');
    });

    it('keeps packages that were not republished, with their remote entities intact', () => {
        const remote = remoteWith(
            { folder: 'seedcord', fullName: 'seedcord', versions: ['0.10.6'], entities: { client: 'class' } },
            { folder: 'utils', fullName: '@seedcord/utils', versions: ['1.0.0'], entities: { chunk: 'function' } }
        );

        const inputs = union(remote, [emit('seedcord', '0.10.7', { entities: { client: 'class', boot: 'function' } })]);

        expect(inputs.find((input) => input.folder === 'utils')).toMatchObject({
            fullName: '@seedcord/utils',
            versions: ['1.0.0'],
            entities: { chunk: 'function' }
        });
    });

    it('overwrites entities for a republished package with the freshly emitted tone map', () => {
        const remote = remoteWith({
            folder: 'seedcord',
            fullName: 'seedcord',
            versions: ['0.10.6'],
            entities: { stale: 'class' }
        });

        const inputs = union(remote, [emit('seedcord', '0.10.7', { entities: { fresh: 'interface' } })]);

        expect(inputs.find((input) => input.folder === 'seedcord')?.entities).toEqual({ fresh: 'interface' });
    });

    it('adds a brand-new package that is absent from the remote index, without touching the others', () => {
        const remote = remoteWith({ folder: 'seedcord', fullName: 'seedcord', versions: ['0.10.6'] });

        const inputs = union(remote, [
            emit('plugin-mongoose', '0.1.0', {
                fullName: '@seedcord/plugin-mongoose',
                entities: { mongoose: 'class' }
            })
        ]);

        expect(inputs.find((input) => input.folder === 'plugin-mongoose')).toMatchObject({
            fullName: '@seedcord/plugin-mongoose',
            versions: ['0.1.0'],
            entities: { mongoose: 'class' }
        });
        expect(versionSet(inputs, 'seedcord')).toEqual(new Set(['0.10.6']));
    });

    it('omits the entities key when neither remote nor emitted supply a tone map', () => {
        const inputs = union(null, [emit('seedcord', '0.11.0-next.0')]);

        expect(inputs[0]).not.toHaveProperty('entities');
    });

    it('keeps the remote description for a package that was not republished', () => {
        const remote = remoteWith(
            { folder: 'seedcord', fullName: 'seedcord', versions: ['0.10.6'] },
            { folder: 'utils', fullName: '@seedcord/utils', versions: ['1.0.0'], description: 'Utility helpers.' }
        );

        const inputs = union(remote, [emit('seedcord', '0.10.7')]);

        expect(inputs.find((input) => input.folder === 'utils')?.description).toBe('Utility helpers.');
    });

    it('overwrites the description for a republished package with the freshly emitted one', () => {
        const remote = remoteWith({
            folder: 'utils',
            fullName: '@seedcord/utils',
            versions: ['1.0.0'],
            description: 'Stale blurb.'
        });

        const inputs = union(remote, [
            emit('utils', '1.0.1', { fullName: '@seedcord/utils', description: 'Fresh blurb.' })
        ]);

        expect(inputs.find((input) => input.folder === 'utils')?.description).toBe('Fresh blurb.');
    });

    it('omits the description key when neither remote nor emitted supply one', () => {
        const inputs = union(null, [emit('seedcord', '0.11.0-next.0')]);

        expect(inputs[0]).not.toHaveProperty('description');
    });

    it('keeps the remote workspace for a package that was not republished', () => {
        const remote = remoteWith(
            { folder: 'seedcord', fullName: 'seedcord', versions: ['0.10.6'] },
            { folder: 'utils', fullName: '@seedcord/utils', versions: ['1.0.0'], workspace: 'packages' }
        );

        const inputs = union(remote, [emit('seedcord', '0.10.7')]);

        expect(inputs.find((input) => input.folder === 'utils')?.workspace).toBe('packages');
    });

    it('passes the emitted workspace through to the rebuilt index', () => {
        const inputs = union(null, [
            emit('mongoose', '0.1.0', { fullName: '@seedcord/plugin-mongoose', workspace: 'plugins' })
        ]);

        const rebuilt = buildIndex(inputs, { updatedAt: UPDATED_AT });
        expect(rebuilt.packages.mongoose?.workspace).toBe('plugins');
    });

    it('overwrites the workspace for a republished package with the freshly emitted one', () => {
        const remote = remoteWith({
            folder: 'utils',
            fullName: '@seedcord/utils',
            versions: ['1.0.0'],
            workspace: 'tooling'
        });

        const inputs = union(remote, [emit('utils', '1.0.1', { fullName: '@seedcord/utils', workspace: 'packages' })]);

        expect(inputs.find((input) => input.folder === 'utils')?.workspace).toBe('packages');
    });

    it('omits the workspace key when neither remote nor emitted supply one', () => {
        const inputs = union(null, [emit('seedcord', '0.11.0-next.0')]);

        expect(inputs[0]).not.toHaveProperty('workspace');
    });

    it('keeps the stable entity map when a prerelease publishes', () => {
        const remote = remoteWith({
            folder: 'core',
            fullName: '@seedcord/core',
            versions: ['0.7.0'],
            entities: { logger: 'class' }
        });

        const inputs = union(remote, [
            emit('core', '0.8.0-next.0', { fullName: '@seedcord/core', entities: { 'new-thing': 'interface' } })
        ]);

        expect(inputs.find((input) => input.folder === 'core')?.entities).toEqual({ logger: 'class' });
    });

    it('keeps the newest stable entity map when an older minor gets a backport', () => {
        const remote = remoteWith({
            folder: 'core',
            fullName: '@seedcord/core',
            versions: ['0.8.0', '0.9.0'],
            entities: { logger: 'class' }
        });

        const inputs = union(remote, [
            emit('core', '0.8.1', { fullName: '@seedcord/core', entities: { 'old-thing': 'interface' } })
        ]);

        expect(inputs.find((input) => input.folder === 'core')?.entities).toEqual({ logger: 'class' });
    });

    it('takes the entity map from a stable publish', () => {
        const remote = remoteWith({
            folder: 'core',
            fullName: '@seedcord/core',
            versions: ['0.7.0'],
            entities: { logger: 'class' }
        });

        const inputs = union(remote, [
            emit('core', '0.8.0', { fullName: '@seedcord/core', entities: { logger: 'interface' } })
        ]);

        expect(inputs.find((input) => input.folder === 'core')?.entities).toEqual({ logger: 'interface' });
    });

    it("takes the entity map from a release candidate that npm's latest tag points at", () => {
        const remote = remoteWith({
            folder: 'core',
            fullName: '@seedcord/core',
            versions: ['0.15.0'],
            entities: { logger: 'class' }
        });
        const registry = new NpmRegistry(
            new Map([['@seedcord/core', { deprecated: new Set<string>(), latestTag: '1.0.0-rc.0' }]])
        );

        const inputs = union(
            remote,
            [emit('core', '1.0.0-rc.0', { fullName: '@seedcord/core', entities: { logger: 'interface' } })],
            registry
        );

        expect(inputs.find((input) => input.folder === 'core')).toMatchObject({
            npmLatest: '1.0.0-rc.0',
            entities: { logger: 'interface' }
        });
    });

    it('moves the index head down to the newest version that npm has not deprecated', () => {
        const registry = new NpmRegistry(
            new Map([
                ['@seedcord/plugin-mongoose', { deprecated: new Set(['1.0.0', '1.0.1-next.0']), latestTag: undefined }]
            ])
        );

        const inputs = union(
            remoteWith({
                folder: 'plugin-mongoose',
                fullName: '@seedcord/plugin-mongoose',
                versions: ['1.0.0', '0.2.1', '0.1.4', '1.0.1-next.0']
            }),
            [],
            registry
        );
        const index = buildIndex(inputs, { updatedAt: UPDATED_AT });

        expect(index.packages['plugin-mongoose']?.latest).toBe('0.2.1');
        expect(index.packages['plugin-mongoose']?.stable?.latestByMajor).toEqual({ '0': '0.2.1' });
    });
});
