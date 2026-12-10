import { setTimeout } from 'node:timers/promises';

import { describe, expect, it } from 'vite-plus/test';

import { KeyedQueue } from '#src/misc/KeyedQueue';

describe('KeyedQueue', () => {
    it("runs a call for the same key right away from inside that key's task", async () => {
        const queue = new KeyedQueue();
        const order: string[] = [];

        await queue.run('k', async () => {
            order.push('outer');
            await queue.read('k', () => Promise.resolve(order.push('read')));
            await queue.run('k', () => Promise.resolve(order.push('inner')));
        });

        expect(order).toEqual(['outer', 'read', 'inner']);
    });

    it('makes a timer that a task started wait for the tasks queued after it', async () => {
        const queue = new KeyedQueue();
        const order: string[] = [];
        let fromTimer: Promise<unknown> | undefined;

        await queue.run('k', () => {
            globalThis.setTimeout(() => {
                fromTimer = queue.run('k', () => Promise.resolve(order.push('timer')));
            }, 5);
            return Promise.resolve();
        });
        const slow = queue.run('k', async () => {
            await setTimeout(20);
            order.push('queued');
        });
        await setTimeout(10);
        await Promise.all([slow, fromTimer]);

        expect(order).toEqual(['queued', 'timer']);
    });
});
