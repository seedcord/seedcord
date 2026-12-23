import { HttpStatus } from '@seedcord/utils/internal/http';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { NpmRegistry } from '#src/docs/NpmRegistry';

const PACKUMENT = {
    'dist-tags': { latest: '1.0.0-rc.0', next: '1.0.0-rc.0' },
    versions: { '0.15.0': {}, '0.14.0': { deprecated: 'use 0.15' }, '1.0.0-rc.0': {} }
};

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('NpmRegistry.read', () => {
    it("reads npm's latest tag and the deprecated versions from one request", async () => {
        const fetch = vi.fn(() => Promise.resolve(Response.json(PACKUMENT)));
        vi.stubGlobal('fetch', fetch);

        const registry = await NpmRegistry.read(['@seedcord/core'], () => {});

        expect(fetch).toHaveBeenCalledOnce();
        expect(registry.latestTag('@seedcord/core')).toBe('1.0.0-rc.0');
        expect(registry.withoutDeprecated('@seedcord/core', ['0.15.0', '0.14.0'])).toEqual(['0.15.0']);
    });

    it("keeps every version and doesn't return a tag when the registry fails", async () => {
        vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: HttpStatus.InternalServerError })));
        const warn = vi.fn();

        const registry = await NpmRegistry.read(['@seedcord/core'], warn);

        expect(warn).toHaveBeenCalledOnce();
        expect(registry.latestTag('@seedcord/core')).toBeUndefined();
        expect(registry.withoutDeprecated('@seedcord/core', ['0.15.0', '0.14.0'])).toEqual(['0.15.0', '0.14.0']);
    });
});
