import { context, ROOT_CONTEXT, trace } from '@opentelemetry/api';
import { suppressTracing } from '@opentelemetry/core';

import { requestSpanOf } from '#src/calls/CallSignals';
import { errorTypeOf, markFailed } from '#src/dispatch/markFailed';
import { ATTR } from '#src/plugin/names';

import type { OtelOptions } from '#src/plugin/OtelOptions';
import type { Attributes, Context, Tracer } from '@opentelemetry/api';
import type { DispatchEvent, Plugin } from '@seedcord/core/plugin';

export type Next = Parameters<NonNullable<Plugin['aroundDispatch']>>[1];

export class DispatchSpans {
    private readonly traced = new WeakSet<DispatchEvent['dispatch']>();

    constructor(
        private readonly tracer: Tracer,
        private readonly options: Pick<OtelOptions, 'skip' | 'autocomplete'>,
        // discord.js emits events inside whatever span was active. without this, every later dispatch joins that trace
        private readonly startsOwnTrace: boolean
    ) {}

    public async around(event: DispatchEvent, next: Next): Promise<void> {
        if (!this.traces(event)) {
            // otherwise each REST and kv call in here would start its own span.
            // this.trace.setAttributes() would also write to a request span around the dispatch
            if (event.phase === 'dispatch')
                await context.with(suppressTracing(trace.deleteSpan(context.active())), next);
            else await next();
            return;
        }

        const parent = this.parentOf(event);
        const span = this.tracer.startSpan(this.nameOf(event), { attributes: this.attributesOf(event) }, parent);
        try {
            const result = await context.with(trace.setSpan(parent, span), next);
            span.setAttribute(ATTR.outcome, result.outcome);
            // next() resolves with a failed handler's error. it only rejects when a hook breaks
            if (result.outcome === 'failed') markFailed(span, errorTypeOf(result.caught));
        } catch (caught) {
            span.setAttribute(ATTR.outcome, 'failed');
            markFailed(span, errorTypeOf(caught));
            throw caught;
        } finally {
            span.end();
        }
    }

    // asks skip() once per dispatch. a skip() that samples at random would otherwise leave steps without a parent
    private traces({ phase, dispatch }: DispatchEvent): boolean {
        if (phase !== 'dispatch') return this.traced.has(dispatch);
        if (dispatch.kind === 'autocomplete' && this.options.autocomplete !== true) return false;
        if (this.options.skip?.(dispatch) === true) return false;
        this.traced.add(dispatch);
        return true;
    }

    private nameOf({ phase, dispatch }: DispatchEvent): string {
        return phase === 'dispatch' ? dispatch.routeId : phase;
    }

    private parentOf({ phase }: DispatchEvent): Context {
        const active = context.active();
        if (phase !== 'dispatch' || !this.startsOwnTrace) return active;
        const request = requestSpanOf(active);
        return request ? trace.setSpan(ROOT_CONTEXT, request) : ROOT_CONTEXT;
    }

    private attributesOf({ phase, handler, dispatch }: DispatchEvent): Attributes {
        if (phase !== 'dispatch') {
            return { [ATTR.dispatchId]: dispatch.id, [ATTR.phase]: phase, [ATTR.handler]: handler ?? undefined };
        }
        return {
            [ATTR.dispatchId]: dispatch.id,
            [ATTR.route]: dispatch.routeId,
            [ATTR.fallback]: dispatch.fallback,
            ...(dispatch.kind === 'event'
                ? { [ATTR.eventName]: dispatch.route }
                : { [ATTR.interactionKind]: dispatch.kind })
        };
    }
}
