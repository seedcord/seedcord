import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';

export class FlushOnlyMetricReader extends PeriodicExportingMetricReader {
    // skips the parent's interval because workerd doesn't run a timer between requests
    protected override onInitialized(): void {}
}
