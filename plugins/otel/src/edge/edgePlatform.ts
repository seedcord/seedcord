import { afterRequestWork } from '@seedcord/core/internal';

import { EdgeContextManager } from '#src/edge/EdgeContextManager';
import { FlushOnlyMetricReader } from '#src/edge/FlushOnlyMetricReader';

import type { Platform } from '#src/plugin/OtelPlugin';

const NOTHING_TO_STOP: Disposable = { [Symbol.dispose]: () => undefined };

export const edgePlatform: Platform = {
    providers: {
        metricReader: (exporter) => new FlushOnlyMetricReader({ exporter }),
        // short because waitUntil holds the request open for the whole flush, even with the collector down
        exportTimeoutMs: 2 * 1000,
        runtimeMetrics: () => NOTHING_TO_STOP,
        contextManager: () => new EdgeContextManager()
    },
    // workerd's fetch doesn't use undici
    undiciSpans: () => NOTHING_TO_STOP,
    flushAfterWork: (signals) => afterRequestWork(() => signals.flush())
};
