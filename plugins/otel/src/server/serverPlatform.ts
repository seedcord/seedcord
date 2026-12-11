import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { RuntimeNodeInstrumentation } from '@opentelemetry/instrumentation-runtime-node';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';

import { UndiciSpans } from '#src/undici/UndiciSpans';

import type { Platform } from '#src/plugin/OtelPlugin';

export const serverPlatform: Platform = {
    providers: {
        metricReader: (exporter) => new PeriodicExportingMetricReader({ exporter }),
        // the OTLP exporters' own default
        exportTimeoutMs: 10 * 1000,
        runtimeMetrics: () => ({
            [Symbol.dispose]: registerInstrumentations({ instrumentations: [new RuntimeNodeInstrumentation()] })
        }),
        contextManager: () => new AsyncLocalStorageContextManager()
    },
    undiciSpans: (api, signals) => new UndiciSpans(api, signals),
    // the periodic reader and the batch processors export on their own timers
    flushAfterWork: () => undefined
};
