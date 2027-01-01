import { context, createContextKey, ROOT_CONTEXT, SpanKind, trace } from '@opentelemetry/api';
import {
    ATTR_HTTP_REQUEST_METHOD,
    ATTR_HTTP_RESPONSE_STATUS_CODE,
    ATTR_SERVER_ADDRESS,
    ATTR_URL_PATH,
    ATTR_URL_QUERY
} from '@opentelemetry/semantic-conventions';
import { keepDefined } from '@seedcord/utils';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { mapKeys } from 'es-toolkit/object/mapKeys';

import { errorTypeOf, markFailed } from '#src/dispatch/markFailed';
import { ATTR, METRIC } from '#src/plugin/names';
import { secondsHistogram, toSeconds } from '#src/plugin/secondsHistogram';
import { templateQuery } from '#src/rest/templateQuery';

import type { Attributes, Context, Counter, Histogram, Meter, Span, Tracer } from '@opentelemetry/api';
import type { KvEvent, RequestEvent, RequestResponse, RestEvent, RestResponse, WorkEvent } from '@seedcord/core/plugin';

interface Call<Result> {
    readonly name: string;
    readonly kind: SpanKind;
    readonly attributes: Attributes;
    // gets the call's span, or undefined with traces off
    readonly next: (span: Span | undefined) => Promise<Result>;
    // only http calls have one. a kv or work error with a status field isn't an http status
    readonly statusOf?: (settled: PromiseSettledResult<Result>) => number | undefined;
    readonly record?: (seconds: number, status: number | undefined) => void;
}

interface Instruments {
    readonly restRequests: Counter;
    readonly restDuration: Histogram;
    readonly kvDuration: Histogram;
    readonly workDuration: Histogram;
}

// @discordjs/rest rejects a 4xx or 5xx with a DiscordAPIError or an HTTPError, and both have the status
function restStatusOf(settled: PromiseSettledResult<RestResponse>): number | undefined {
    if (settled.status === 'fulfilled') return settled.value.status;
    const reason: unknown = settled.reason;
    return Error.isError(reason) && 'status' in reason && typeof reason.status === 'number' ? reason.status : undefined;
}

// otel's conventions count a call that throws as failed. they treat a server span that answers with a 5xx the same way
function failureOf(settled: PromiseSettledResult<unknown>, status: number | undefined): string | undefined {
    if (settled.status === 'rejected') return errorTypeOf(settled.reason);
    return status !== undefined && status >= HttpStatus.InternalServerError ? String(status) : undefined;
}

const REQUEST_KEY = createContextKey('@seedcord/plugin-otel request');

function insideRequest(base: Context, request: Span): Context {
    return base.setValue(REQUEST_KEY, request);
}

// a gateway bot gets webhook events over HTTP. the dispatch for each one nests under its request.
// starts from ROOT_CONTEXT because the active one can hold a skipped dispatch's suppressTracing
export function dispatchParentOf(active: Context): Context {
    // justified: only insideRequest() sets this key, always to the request's span. otel's trace.getSpan() casts its own key's value to Span too
    const request = active.getValue(REQUEST_KEY) as Span | undefined;
    return request ? trace.setSpan(insideRequest(ROOT_CONTEXT, request), request) : ROOT_CONTEXT;
}

export class CallSignals {
    private readonly instruments: Instruments | undefined;
    private readonly server: string;

    constructor(
        private readonly tracer: Tracer | undefined,
        meter: Meter | undefined,
        api: string
    ) {
        this.server = new URL(api).hostname;
        this.instruments = meter && {
            restRequests: meter.createCounter(METRIC.restRequests),
            restDuration: secondsHistogram(meter, METRIC.restDuration),
            kvDuration: secondsHistogram(meter, METRIC.kvDuration),
            workDuration: secondsHistogram(meter, METRIC.workDuration)
        };
    }

    public async rest({ method, route, query }: RestEvent, next: () => Promise<RestResponse>): Promise<void> {
        const counted = { [ATTR.restRoute]: route, [ATTR_HTTP_REQUEST_METHOD]: method };
        await this.timed({
            name: `${method} ${route}`,
            kind: SpanKind.CLIENT,
            attributes: {
                ...counted,
                [ATTR.urlTemplate]: route,
                [ATTR_URL_QUERY]: query && query.size > 0 ? templateQuery(query) : undefined,
                [ATTR_SERVER_ADDRESS]: this.server
            },
            next,
            statusOf: restStatusOf,
            record: (seconds, status) => {
                // a network error doesn't have a status. without keepDefined, the metric exports that key as an empty value
                const attributes = keepDefined({ ...counted, [ATTR_HTTP_RESPONSE_STATUS_CODE]: status });
                this.instruments?.restRequests.add(1, attributes);
                this.instruments?.restDuration.record(seconds, attributes);
            }
        });
    }

    public async request({ request, discord }: RequestEvent, next: () => Promise<RequestResponse>): Promise<void> {
        // just the method for the name because a plugin route can have ids in its path.
        // the query can hold a secret like an OAuth callback's code. that's why url.query isn't here
        await this.timed({
            name: request.method,
            kind: SpanKind.SERVER,
            // the SDK doesn't export an undefined attribute, like discord on a request that Discord didn't sign
            attributes: {
                [ATTR_HTTP_REQUEST_METHOD]: request.method,
                [ATTR_URL_PATH]: new URL(request.url).pathname,
                [ATTR.requestDiscord]: discord
            },
            next: (span) => (span ? context.with(insideRequest(context.active(), span), next) : next()),
            statusOf: (settled) => (settled.status === 'fulfilled' ? settled.value.status : undefined)
        });
    }

    public async kv({ operation, collection }: KvEvent, next: () => Promise<unknown>): Promise<void> {
        // the key can hold a user id
        const path = collection.join(':');
        const attributes = { [ATTR.kvOperation]: operation, [ATTR.kvCollection]: path };
        await this.timed({
            name: `kv ${operation} ${path}`,
            kind: SpanKind.CLIENT,
            attributes,
            next,
            record: (seconds) => this.instruments?.kvDuration.record(seconds, attributes)
        });
    }

    public async work({ plugin, name, attributes }: WorkEvent, next: () => Promise<unknown>): Promise<void> {
        const counted = { [ATTR.workPlugin]: plugin, [ATTR.workName]: name };
        await this.timed({
            name,
            kind: SpanKind.INTERNAL,
            attributes: { ...counted, ...mapKeys(attributes, (_value, key) => `${ATTR.workAttribute}.${key}`) },
            next,
            record: (seconds) => this.instruments?.workDuration.record(seconds, counted)
        });
    }

    private async timed<Result>({ name, kind, attributes, next, statusOf, record }: Call<Result>): Promise<void> {
        const started = performance.now();
        const span = this.tracer?.startSpan(name, { kind, attributes });
        const [settled] = await Promise.allSettled([
            span ? context.with(trace.setSpan(context.active(), span), () => next(span)) : next(undefined)
        ]);
        const status = statusOf?.(settled);
        const failure = failureOf(settled, status);
        if (span) {
            if (status !== undefined) span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, status);
            if (failure !== undefined) markFailed(span, failure);
            span.end();
        }
        record?.(toSeconds(performance.now() - started), status);
        if (settled.status === 'fulfilled') return;
        const reason: unknown = settled.reason;
        throw reason;
    }
}
