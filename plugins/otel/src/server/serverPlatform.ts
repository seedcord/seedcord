import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { RuntimeNodeInstrumentation } from '@opentelemetry/instrumentation-runtime-node';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';

import { RestSpans } from '#src/rest/RestSpans';

import type { Platform } from '#src/plugin/OtelPlugin';

export const serverPlatform: Platform = {
    providers: {
        metricReader: (exporter) => new PeriodicExportingMetricReader({ exporter }),
        // the OTLP exporters' own default
        exportTimeoutMs: 10 * 1000,
        runtimeMetrics: () => ({
            [Symbol.dispose]: registerInstrumentations({ instrumentations: [new RuntimeNodeInstrumentation()] })
        })
    },
    restSpans: (api, traces) => new RestSpans(api, traces),
    // undici's http.client.request.duration counts REST calls here. a response listener would
    // make @discordjs/rest clone every response body
    restRequests: () => ({ [Symbol.dispose]: () => undefined }),
    // the periodic reader and the batch processors export on their own timers
    flushAfterWork: () => undefined
};
