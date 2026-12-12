import { describe, it, expect } from 'vite-plus/test';

import { Bus } from '#subscribers/index';

import type { CoreBase } from '#interfaces/CoreBase';

// justified: the Bus only stores core, no member is read during construction
function stubBus(): Bus {
    return new Bus({} as unknown as CoreBase);
}

describe('the Bus surface a bot author reaches', () => {
    it('exposes only publish', () => {
        const bus = stubBus();

        for (const name of ['register', 'unregister', 'registerDefaults', 'verifyWebhooks', 'registeredCount']) {
            expect(name in bus).toBe(false);
        }
        expect(typeof bus.publish).toBe('function');
    });
});
