import { describe, expect, it } from 'vite-plus/test';

import { requestScope } from '#src/requestScope';
import { Subscribe } from '#subscribers/decorators/Subscribe';
import { PublishDefault } from '#subscribers/publishDefault';
import { UnregisterSubscriber } from '#subscribers/slots';
import { Subscriber } from '#subscribers/Subscriber';
import { busWith } from '#tests/utils/busWith';

import type { CoreBase } from '#interfaces/CoreBase';
import type { Bus } from '#subscribers/Bus';

const finished: string[] = [];

@Subscribe(['unknownException'])
class Slow extends Subscriber<'unknownException', CoreBase> {
    async execute(): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 0));
        finished.push('slow');
    }
}

function requestWaitsOn(bus: Bus): Promise<unknown>[] {
    const waiting: Promise<unknown>[] = [];
    requestScope.run({ waitUntil: (work) => void waiting.push(work) }, () => {
        bus[PublishDefault]('unknownException', {
            uuid: crypto.randomUUID(),
            dispatchId: null,
            error: new Error('boom'),
            origin: 'slash:probe'
        });
    });
    return waiting;
}

describe('a publish inside a request', () => {
    it('makes the request wait for the subscribers', async () => {
        finished.length = 0;

        await Promise.all(requestWaitsOn(busWith(Slow)));

        expect(finished).toEqual(['slow']);
    });

    it("doesn't make the request wait after the key's only subscriber unregisters", () => {
        const bus = busWith(Slow);
        bus[UnregisterSubscriber](Slow);

        expect(requestWaitsOn(bus)).toEqual([]);
    });
});
