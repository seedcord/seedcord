import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout } from 'node:timers/promises';

import { SeedcordErrorCode } from '@seedcord/errors';
import { describe, expect, it, vi } from 'vite-plus/test';

import { Plugin } from '#src/plugin/Plugin';
import { wrapRestCalls } from '#src/rest/wrapRestCalls';
import { admitted } from '#tests/utils/admitted';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { RestEvent, RestResponse } from '#src/rest/RestEvent';
import type { SubscriptionData } from '#subscribers/types/Subscriptions';
import type * as DiscordRest from '@discordjs/rest';
import type { REST, ResponseLike } from '@discordjs/rest';

const WINDOW_MS = 1000;
const CHANNEL = '123456789012345678';
const TOKEN = `aW50ZXJhY3Rpb246${'x'.repeat(150)}`;

// tests/setup.ts stubs REST. these tests need the real get() because it calls queueRequest
const { REST: RealRest, RequestMethod } = await vi.importActual<typeof DiscordRest>('@discordjs/rest');

function restAnswering(outcome: 'ok' | 'fails', finished: string[]): REST {
    const rest = new RealRest({ version: '10' }).setToken('token');
    rest.queueRequest = async (): Promise<ResponseLike> => {
        // the drain only has work to wait for if the request outlives the handler
        await setTimeout(20);
        finished.push('request');
        if (outcome === 'fails') throw new Error('Missing Access');
        return new Response('{}');
    };
    return rest;
}

describe('wrapRestCalls', () => {
    it('makes the drain wait for a request that nothing awaited', async () => {
        const finished: string[] = [];
        const rest = wrapRestCalls(new TestPluginHost(), restAnswering('ok', finished));
        const inFlight = admitted();

        await inFlight.admit(() => {
            void rest.get('/users/@me');
            return Promise.resolve();
        });
        await inFlight.drain(WINDOW_MS);

        expect(finished).toEqual(['request']);
    });

    it('rejects a failed request only to the caller that awaits it', async () => {
        const host = new TestPluginHost();
        const reported: SubscriptionData<'unknownException'>[] = [];
        host.bus.on('unknownException', (data) => reported.push(data));
        const rest = wrapRestCalls(host, restAnswering('fails', []));
        const inFlight = admitted();

        let caught: unknown;
        await inFlight.admit(async () => {
            caught = await rest.get('/users/@me').catch((error: unknown) => error);
        });
        await inFlight.drain(WINDOW_MS);

        expect(caught).toMatchObject({ message: 'Missing Access' });
        expect(reported).toEqual([]);
    });
});

const trace = new AsyncLocalStorage<string>();

interface Seen {
    readonly events: RestEvent[];
    readonly statuses: number[];
}

function tracing(seen: Seen): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        public override async aroundRest(event: RestEvent, next: () => Promise<RestResponse>): Promise<void> {
            seen.events.push(event);
            const response = await trace.run(event.route, next);
            seen.statuses.push(response.status);
        }
    };
}

function restReading(stores: string[]): REST {
    const rest = new RealRest({ version: '10' }).setToken('token');
    rest.queueRequest = (): Promise<ResponseLike> => {
        stores.push(trace.getStore() ?? 'outside');
        return Promise.resolve(Response.json({}));
    };
    return rest;
}

describe('aroundRest', () => {
    it('runs each call inside the hook with the method, route template, and query', async () => {
        const host = new TestPluginHost();
        const seen: Seen = { events: [], statuses: [] };
        host.attach('traced', tracing(seen));
        const stores: string[] = [];
        const rest = wrapRestCalls(host, restReading(stores));

        await rest.get(`/channels/${CHANNEL}/messages`, { query: new URLSearchParams({ limit: '5' }) });
        await rest.post(`/interactions/${CHANNEL}/${TOKEN}/callback?with_response=true`, { body: {} });
        // Routes.user('@me') writes @ as %40
        await rest.get('/users/%40me');

        expect(seen.events.map(({ method, route }) => `${method} ${route}`)).toEqual([
            'GET /channels/:id/messages',
            'POST /interactions/:id/:token/callback',
            'GET /users/@me'
        ]);
        expect(seen.events.map(({ query }) => query?.toString())).toEqual(['limit=5', 'with_response=true', undefined]);
        expect(JSON.stringify(seen.events)).not.toContain(TOKEN);
        expect(stores).toEqual(['/channels/:id/messages', '/interactions/:id/:token/callback', '/users/@me']);
        expect(seen.statuses).toEqual([200, 200, 200]);
    });

    it("rejects the call when @discordjs/rest doesn't have the route template", async () => {
        const host = new TestPluginHost();
        host.attach('traced', tracing({ events: [], statuses: [] }));
        const plain = restReading([]);
        // a constructor without generateRouteData acts like a @discordjs/rest version that removed it
        Object.defineProperty(plain, 'constructor', { value: {} });
        const rest = wrapRestCalls(host, plain);

        const call = rest.queueRequest({ method: RequestMethod.Get, fullRoute: '/users/@me' });

        await expect(call).rejects.toMatchObject({ code: SeedcordErrorCode.CoreRestRouteUnavailable });
    });
});
