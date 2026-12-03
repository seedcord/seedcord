import { setTimeout } from 'node:timers/promises';

import { Logger } from '@seedcord/logger';
import { describe, expect, it } from 'vite-plus/test';

import { InFlight } from '#src/lifecycle/InFlight';
import { waitUntil } from '#src/requestScope';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { SubscriptionData } from '#subscribers/types/Subscriptions';

const WINDOW_MS = 1000;

function admitted(): InFlight {
    const inFlight = new InFlight(new Logger('Test'), 'Test');
    inFlight.open();
    return inFlight;
}

describe('waitUntil', () => {
    it('reports a rejected promise as an unknownException', async () => {
        const host = new TestPluginHost();
        const reported: SubscriptionData<'unknownException'>[] = [];
        host.bus.on('unknownException', (data) => reported.push(data));
        const inFlight = admitted();
        const failure = new Error('save failed');

        await inFlight.admit(() => {
            waitUntil(Promise.reject(failure));
            return Promise.resolve();
        });
        await inFlight.drain(WINDOW_MS);

        expect(reported).toMatchObject([{ error: failure, origin: 'waitUntil', dispatchId: null }]);
    });

    it('keeps the drain waiting for the work it was given', async () => {
        const inFlight = admitted();
        const finished: string[] = [];

        await inFlight.admit(() => {
            waitUntil(setTimeout(20).then(() => finished.push('kept open')));
            return Promise.resolve();
        });
        await inFlight.drain(WINDOW_MS);

        expect(finished).toEqual(['kept open']);
    });
});
