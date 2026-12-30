import https, { get } from 'node:https';
import { createRequire, syncBuiltinESMExports } from 'node:module';

import { SeedcordErrorCode } from '@seedcord/errors';
import { beforeAll, describe, expect, it } from 'vitest';

import { takeOverBunNetwork } from '#src/session/bunNetwork';
import { connectNetwork, takeOverNetwork } from '#src/session/network';
import { newDiscord } from '#tests/discord/fakeDiscord';

const URL_IN_DISCORD = 'https://discord.com/api/v10/guilds/1';

// CI runs on Node. to run these, use bun --bun node_modules/vitest/vitest.mjs run bun-network
describe.runIf(process.versions.bun !== undefined)('on Bun', () => {
    beforeAll(() => {
        takeOverNetwork();
        takeOverBunNetwork();
        syncBuiltinESMExports();
    });

    it("discord.js's undici gets the fake's files", async () => {
        using _network = connectNetwork({ discord: newDiscord(), watch: (work) => work });
        // justified: every version of undici exports fetch
        const undici = createRequire(import.meta.url)('undici') as { readonly fetch: typeof fetch };
        const avatar = await undici.fetch('https://cdn.discordapp.com/avatars/1/a.png');
        expect(await avatar.text()).toContain('PNG');
    });

    it('a request to Discord through node:https or undici throws', () => {
        // justified: every version of undici exports request
        const undici = createRequire(import.meta.url)('undici') as { readonly request: (target: object) => unknown };
        const refused = expect.objectContaining({ code: SeedcordErrorCode.TestingSetupInvalid }) as Error;
        expect(() => https.get(URL_IN_DISCORD)).toThrow(refused);
        expect(() => get(new URL(URL_IN_DISCORD))).toThrow(refused);
        expect(() => https.request({ hostname: 'discord.com', path: '/api/v10/guilds/1' })).toThrow(refused);
        expect(() => undici.request({ origin: 'https://discord.com', path: '/api/v10/guilds/1' })).toThrow(refused);
    });
});
