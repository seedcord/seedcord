import { waitUntil } from '@seedcord/core';

import { FlushOnlyMetricReader } from '#src/edge/FlushOnlyMetricReader';
import { countRestRequests } from '#src/rest/countRestRequests';

import type { Platform } from '#src/plugin/OtelPlugin';

const NOTHING_TO_STOP: Disposable = { [Symbol.dispose]: () => undefined };

export const edgePlatform: Platform = {
    providers: {
        metricReader: (exporter) => new FlushOnlyMetricReader({ exporter }),
        // short because waitUntil keeps the request open until the flush ends, even when the collector is down
        exportTimeoutMs: 2 * 1000,
        runtimeMetrics: () => NOTHING_TO_STOP
    },
    restSpans: () => NOTHING_TO_STOP,
    // the only REST metric on workerd because the plugin can't trace the Worker's fetch
    restRequests: countRestRequests,
    flushAfterWork: (signals) => waitUntil(signals.flush())
};
