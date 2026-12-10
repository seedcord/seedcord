import type { Histogram, Meter } from '@opentelemetry/api';

// otel's default buckets run 0 to 10000 for milliseconds. these are its semantic conventions' buckets for
// HTTP durations in seconds
// eslint-disable-next-line no-magic-numbers -- bucket boundaries copied from the otel spec
const SECONDS_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10];

export function toSeconds(ms: number): number {
    return ms / 1000;
}

export function secondsHistogram(meter: Meter, name: string): Histogram {
    return meter.createHistogram(name, { unit: 's', advice: { explicitBucketBoundaries: SECONDS_BUCKETS } });
}
