import {
    AggregationTemporality,
    InMemoryMetricExporter,
    MeterProvider,
    PeriodicExportingMetricReader
} from '@opentelemetry/sdk-metrics';

import type { Meter } from '@opentelemetry/api';

export interface TestMeter extends AsyncDisposable {
    readonly meter: Meter;
    readonly firstValue: () => Promise<unknown>;
}

export function testMeter(): TestMeter {
    const reader = new PeriodicExportingMetricReader({
        exporter: new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE)
    });
    const provider = new MeterProvider({ readers: [reader] });
    return {
        meter: provider.getMeter('test'),
        firstValue: async () => {
            const { resourceMetrics } = await reader.collect();
            return resourceMetrics.scopeMetrics[0]?.metrics[0]?.dataPoints[0]?.value;
        },
        [Symbol.asyncDispose]: () => provider.shutdown()
    };
}
