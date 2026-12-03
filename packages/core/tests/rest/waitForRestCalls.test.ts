import { setTimeout } from 'node:timers/promises';

import { Logger } from '@seedcord/logger';
import { describe, expect, it, vi } from 'vite-plus/test';

import { InFlight } from '#src/lifecycle/InFlight';
import { waitForRestCalls } from '#src/rest/waitForRestCalls';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { SubscriptionData } from '#subscribers/types/Subscriptions';
import type * as DiscordRest from '@discordjs/rest';
import type { REST, ResponseLike } from '@discordjs/rest';

const WINDOW_MS = 1000;

// tests/setup.ts stubs REST. these tests need the real get() because it calls queueRequest
const { REST: RealRest } = await vi.importActual<typeof DiscordRest>('@discordjs/rest');

function admitted(): InFlight {
    const inFlight = new InFlight(new Logger('Test'), 'Test');
    inFlight.open();
    return inFlight;
}

// the drain only has work to wait for if the request outlives the handler by 20ms
function restAnswering(outcome: 'ok' | 'fails', finished: string[]): REST {
    const rest = new RealRest({ version: '10' }).setToken('token');
    rest.queueRequest = async (): Promise<ResponseLike> => {
        await setTimeout(20);
        finished.push('request');
        if (outcome === 'fails') throw new Error('Missing Access');
        return new Response('{}');
    };
    return rest;
}

describe('waitForRestCalls', () => {
    it('keeps the drain waiting for a request nobody awaited', async () => {
        const finished: string[] = [];
        const rest = waitForRestCalls(restAnswering('ok', finished));
        const inFlight = admitted();

        await inFlight.admit(() => {
            void rest.get('/users/@me');
            return Promise.resolve();
        });
        await inFlight.drain(WINDOW_MS);

        expect(finished).toEqual(['request']);
    });

    it('leaves a failed request to the caller that awaits it', async () => {
        const host = new TestPluginHost();
        const reported: SubscriptionData<'unknownException'>[] = [];
        host.bus.on('unknownException', (data) => reported.push(data));
        const rest = waitForRestCalls(restAnswering('fails', []));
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
