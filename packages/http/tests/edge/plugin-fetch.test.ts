import { DEV_URL_HEADER, WORKER_PROBE } from '@seedcord/core/internal';
import { Plugin } from '@seedcord/core/plugin';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { capturingCtx } from '#tests/helpers/interactions';

const calls: string[] = [];

class Page extends Plugin {
    public override init(): Promise<void> {
        calls.push('init');
        return Promise.resolve();
    }

    public override fetch(request: Request): Response | undefined {
        return new URL(request.url).pathname === '/page' ? new Response('page') : undefined;
    }
}

describe('a plugin fetch method on edge', () => {
    afterEach(() => {
        calls.length = 0;
    });

    it('starts the bot for a GET, answers it from the plugin, and ignores the dev header in production', async () => {
        using _env = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig()).attach('page', Page);
        const rewrite = new Request('https://bot.test/', { headers: { [DEV_URL_HEADER]: '/page' } });

        const answered = await seedcord.fetch(new Request('https://bot.test/page'), undefined, capturingCtx());
        const passed = await seedcord.fetch(new Request('https://bot.test/other'), undefined, capturingCtx());
        const rewritten = await seedcord.fetch(rewrite, undefined, capturingCtx());

        expect(await answered.text()).toBe('page');
        expect([passed.status, rewritten.status]).toEqual([HttpStatus.NotFound, HttpStatus.NotFound]);
        expect(calls).toEqual(['init']);
    });

    it('sends a signed-looking interaction to the engine before any plugin', async () => {
        class Everything extends Plugin {
            public override fetch(): Response {
                calls.push('plugin');
                return new Response('plugin');
            }
        }
        using _env = await signedEnv();
        using seedcord = new EdgeBot(edgeConfig()).attach('everything', Everything);
        const forged = new Request('https://bot.test/', {
            method: 'POST',
            headers: { 'x-signature-ed25519': 'ab', 'x-signature-timestamp': String(Math.floor(Date.now() / 1000)) },
            body: JSON.stringify({ type: 1, token: 't' })
        });

        const response = await seedcord.fetch(forged, undefined, capturingCtx());

        expect(response.status).toBe(HttpStatus.Unauthorized);
        expect(calls).toEqual([]);
    });

    it("answers seedcord's probe before it starts", async () => {
        Envapter.useSource(new PortableSource({}));
        using seedcord = new EdgeBot(edgeConfig()).attach('page', Page);
        const probe = new Request('https://bot.test/', { headers: { [WORKER_PROBE.header]: '1' } });

        const response = await seedcord.fetch(probe, undefined, capturingCtx());

        expect(response.status).toBe(WORKER_PROBE.status);
        expect(calls).toEqual([]);
    });
});
