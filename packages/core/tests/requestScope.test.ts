import { setTimeout } from 'node:timers/promises';

import { captureLogs } from '@seedcord/logger/internal';
import { afterEach, describe, expect, it } from 'vite-plus/test';

import { afterRequestWork, waitUntil } from '#src/requestScope';
import { admitted } from '#tests/utils/admitted';
import { TestPluginHost } from '#tests/utils/TestPluginHost';
import { TestServerHost } from '#tests/utils/TestServerHost';

import type { SubscriptionData } from '#subscribers/types/Subscriptions';

const WINDOW_MS = 1000;

describe('waitUntil', () => {
    afterEach(() => {
        TestServerHost.resetHost();
    });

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

    it('logs a rejection without publishing it after the host shuts down', async () => {
        using logs = captureLogs();
        const host = new TestServerHost();
        const reported: SubscriptionData<'unknownException'>[] = [];
        host.bus.on('unknownException', (data) => reported.push(data));
        TestServerHost.resetHost();
        const inFlight = admitted();

        await inFlight.admit(() => {
            waitUntil(Promise.reject(new Error('save failed')));
            return Promise.resolve();
        });
        await inFlight.drain(WINDOW_MS);

        expect(reported).toEqual([]);
        expect(logs.at('error')).toContain('work passed to waitUntil() rejected');
    });

    it('keeps reporting to the live host after a second host fails to construct', async () => {
        const host = new TestServerHost();
        const reported: SubscriptionData<'unknownException'>[] = [];
        host.bus.on('unknownException', (data) => reported.push(data));
        expect(() => new TestServerHost()).toThrow();
        const inFlight = admitted();

        await inFlight.admit(() => {
            waitUntil(Promise.reject(new Error('save failed')));
            return Promise.resolve();
        });
        await inFlight.drain(WINDOW_MS);

        expect(reported).toHaveLength(1);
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

describe('afterRequestWork', () => {
    it('runs once the work that waitUntil kept open settles, and keeps the request open for it', async () => {
        const inFlight = admitted();
        const order: string[] = [];

        await inFlight.admit(() => {
            // the flush still waits for a waitUntil() that the handler calls after afterRequestWork()
            afterRequestWork(() => Promise.resolve(void order.push('flush')));
            waitUntil(
                setTimeout(20).then(() => {
                    order.push('rest call');
                    // afterRequestWork loops because this one starts while the flush is already waiting
                    waitUntil(setTimeout(20).then(() => order.push('kv call')));
                })
            );
            return Promise.resolve();
        });
        await inFlight.drain(WINDOW_MS);

        expect(order).toEqual(['rest call', 'kv call', 'flush']);
    });

    it('still runs outside a request, like for a fault that seedcord reports after the reply', async () => {
        const ran = Promise.withResolvers<string>();

        afterRequestWork(() => Promise.resolve(ran.resolve('flush')));

        await expect(ran.promise).resolves.toBe('flush');
    });
});
