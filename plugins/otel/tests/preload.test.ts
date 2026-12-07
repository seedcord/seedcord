import { INVALID_TRACEID, trace } from '@opentelemetry/api';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { boot, captureLogs, resetOtel } from '#tests/utils/host';

import type { DispatchEvent } from '@seedcord/core';

beforeEach(resetOtel);
afterEach(resetOtel);

function dispatchEvent(): DispatchEvent {
    return {
        phase: 'dispatch',
        handler: null,
        // justified: core hands the hook a DispatchContext, and the plugin reads id, kind, route, routeId, fallback
        dispatch: {
            id: 'dispatch-id',
            kind: 'slash',
            route: 'ban',
            routeId: 'slash:ban',
            fallback: false
        } as unknown as DispatchEvent['dispatch']
    };
}

describe('@seedcord/plugin-otel/preload', () => {
    it('starts the providers before the bot loads, and the plugin reuses them', async () => {
        // the preload that the CLI imports before the bot's modules load. its module runs once per
        // process, and the import below is a cached no-op everywhere else
        await import('#src/preload');

        using captured = captureLogs();
        const booted = boot();
        await booted.otel.aroundDispatch(
            dispatchEvent(),
            () => new Promise((resolve) => resolve({ outcome: 'handled' }))
        );

        // the plugin found the preloaded providers through otel's globals
        expect(captured.at('info').join('\n')).toContain('traces reusing the registered provider');

        // a span through the api reaches the preloaded provider, which records instead of no-op
        const span = trace.getTracer('probe').startSpan('probe.span');
        span.end();
        expect(span.spanContext().traceId === INVALID_TRACEID).toBe(false);
    });
});
