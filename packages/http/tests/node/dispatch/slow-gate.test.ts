import 'reflect-metadata';

import { defineGate, InteractionKind } from '@seedcord/core';
import { GatedMetadataKey } from '@seedcord/core/internal';
import { Logger } from '@seedcord/logger';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { restClients } from '#tests/helpers/restClients';

import { capturingCtx, readyEngine, routedHandler, signedRequest, slashPayload } from './harness';

// a gate moves the fake clock because the warning times gates with performance.now(). the test doesn't wait
async function slowWarnings(gateMs: Record<string, number>, production = false): Promise<(gate: string) => number> {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.useFakeTimers({ toFake: ['performance'] });
    class Guarded extends SlashHandler<never> {
        async execute(): Promise<void> {
            await this.reply('ran');
        }
    }
    const gates = Object.entries(gateMs).map(([name, ms]) =>
        defineGate(name, () => {
            vi.advanceTimersByTime(ms);
        })
    );
    Reflect.defineMetadata(GatedMetadataKey, gates, Guarded);
    using engine = await readyEngine(
        routedHandler(InteractionKind.Slash, 'guarded', Guarded),
        production ? { env: { ENVIRONMENT: 'production' } } : {}
    );
    const ctx = capturingCtx();

    await engine.handle(await signedRequest(engine.signer, slashPayload('guarded')), ctx);
    await ctx.settled();

    return (gate) => warn.mock.calls.filter(([msg]) => msg.includes(gate)).length;
}

beforeEach(() => {
    restClients().length = 0;
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Envapter.useSource(new PortableSource({}));
});

describe('slow-gate dev warning', () => {
    it('warns once when a gate check runs past the 750ms threshold', async () => {
        const warnings = await slowWarnings({ slowgate: 800 });

        expect(warnings('slowgate')).toBe(1);
    });

    it('warns once when several gate checks sum past the threshold together', async () => {
        const warnings = await slowWarnings({ firstgate: 400, secondgate: 400 });

        expect(warnings('firstgate')).toBe(1);
        expect(warnings('secondgate')).toBe(1);
    });

    it('does not warn when a gate check runs under the threshold', async () => {
        const warnings = await slowWarnings({ fastgate: 10 });

        expect(warnings('fastgate')).toBe(0);
    });

    it('never warns in production, even for a slow gate', async () => {
        const warnings = await slowWarnings({ slowgate: 800 }, true);

        expect(warnings('slowgate')).toBe(0);
    });
});
