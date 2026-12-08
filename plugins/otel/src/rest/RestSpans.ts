import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { AlwaysOffSampler, TracerProvider } from '@opentelemetry/sdk-trace';

import { discordRequest } from '#src/rest/discordRequest';

import type { UndiciRequest } from '@opentelemetry/instrumentation-undici';

type DiscordRequest = ReturnType<typeof discordRequest>;

// @discordjs/rest sends through undici's request() on node
export class RestSpans implements Disposable {
    private readonly origins = new Set<string>();
    private readonly requests = new WeakMap<UndiciRequest, DiscordRequest>();
    private readonly disable: () => void;

    constructor(api: string, traces: boolean) {
        this.addApiOrigin(api);
        this.disable = registerInstrumentations({
            // undici still records its duration metric when its spans never sample
            ...(!traces && { tracerProvider: new TracerProvider({ sampler: new AlwaysOffSampler() }) }),
            instrumentations: [
                new UndiciInstrumentation({
                    startSpanHook: (request) => {
                        const discord = this.discordRequestOf(request);
                        if (discord === undefined) return {};
                        this.requests.set(request, discord);
                        return discord.attributes;
                    },
                    // the start hook can't rename the span
                    requestHook: (span, request) => {
                        const discord = this.requests.get(request);
                        if (discord !== undefined) span.updateName(discord.name);
                    }
                })
            ]
        });
    }

    // a REST client pointed at a proxy sends the same tokens in that proxy's paths
    public addApiOrigin(api: string): void {
        this.origins.add(new URL(api).origin);
    }

    public [Symbol.dispose](): void {
        this.disable();
    }

    private discordRequestOf(request: UndiciRequest): DiscordRequest | undefined {
        const url = URL.parse(request.path, request.origin);
        return url !== null && this.origins.has(url.origin) ? discordRequest(url, request.method) : undefined;
    }
}
