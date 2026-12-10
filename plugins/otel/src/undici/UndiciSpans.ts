import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { MeterProvider } from '@opentelemetry/sdk-metrics';
import { AlwaysOffSampler, TracerProvider } from '@opentelemetry/sdk-trace';

import type { Switch } from '#src/plugin/OtelOptions';
import type { ExtractStrict } from 'type-fest';

export type UndiciSignals = Readonly<Record<ExtractStrict<Switch, 'traces' | 'metrics'>, boolean>>;

// traces requests to hosts other than Discord's API, like the bot's own fetch() calls
export class UndiciSpans implements Disposable {
    private readonly skipped = new Set<string>();
    private readonly disable: () => void;

    constructor(api: string, { traces, metrics }: UndiciSignals) {
        this.skipOrigin(api);
        // without these, undici writes the switched-off signal to the global provider, like one from the bot's own SDK
        this.disable = registerInstrumentations({
            ...(!traces && { tracerProvider: new TracerProvider({ sampler: new AlwaysOffSampler() }) }),
            ...(!metrics && { meterProvider: new MeterProvider() }),
            instrumentations: [
                new UndiciInstrumentation({
                    // aroundRest traces these. otherwise undici's span would have an interaction's token in its URL
                    ignoreRequestHook: (request) => this.skipped.has(URL.parse(request.origin)?.origin ?? '')
                })
            ]
        });
    }

    // a REST client pointed at a proxy sends Discord's tokens in that proxy's paths
    public skipOrigin(api: string): void {
        this.skipped.add(new URL(api).origin);
    }

    public [Symbol.dispose](): void {
        this.disable();
    }
}
