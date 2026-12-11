import { afterRequestWork } from '@seedcord/core/internal';

import { FlushOnlyMetricReader } from '#src/edge/FlushOnlyMetricReader';

import type { Platform } from '#src/plugin/OtelPlugin';

const NOTHING_TO_STOP: Disposable = { [Symbol.dispose]: () => undefined };

export const edgePlatform: Platform = {
    providers: {
        metricReader: (exporter) => new FlushOnlyMetricReader({ exporter }),
        // short because waitUntil keeps the request open until the flush ends, even when the collector is down
        exportTimeoutMs: 2 * 1000,
        runtimeMetrics: () => NOTHING_TO_STOP
    },
    // workerd's fetch doesn't use undici
    undiciSpans: () => NOTHING_TO_STOP,
    flushAfterWork: (signals) => afterRequestWork(() => signals.flush())
};
