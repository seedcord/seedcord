import {
    context,
    ROOT_CONTEXT,
    SpanStatusCode,
    trace,
    type Attributes,
    type Context,
    type Span,
    type Tracer
} from '@opentelemetry/api';

import { errorTypeOf, writeExceptionRecord } from './exceptionRecord';
import { ATTR } from './names';

import type { OtelOptions } from './types/Otel';
import type { DispatchEvent, DispatchResult, EventDispatchResult } from '@seedcord/core';

type Next = () => Promise<DispatchResult | EventDispatchResult>;

/**
 * The spans the `aroundDispatch` hook writes: one span per dispatch, one per phase inside it, and a
 * failed span gets status ERROR plus an exception record.
 */
export class DispatchSpans {
    public constructor(
        private readonly tracer: Tracer,
        private readonly options: Pick<OtelOptions, 'filter' | 'autocomplete'>,
        private readonly rootDispatches: boolean
    ) {}

    public async around(event: DispatchEvent, next: Next): Promise<void> {
        if (!this.#spansFor(event)) {
            await next();
            return;
        }

        const span = this.#startSpan(event);
        try {
            const result = await context.with(trace.setSpan(context.active(), span), next);
            // a handler's error never throws here. next() resolves with it
            if (result.outcome === 'failed') this.#markFailed(span, event.dispatch.id, result.caught);
        } catch (caught) {
            // the hook's own crash, which core blames on the plugin
            this.#markFailed(span, event.dispatch.id, caught);
            throw caught;
        } finally {
            span.end();
        }
    }

    // one autocomplete interaction arrives per keystroke. the bot has to opt in for their spans.
    // a filtered dispatch runs without spans, and its metrics still count it
    #spansFor(event: DispatchEvent): boolean {
        const { kind, routeId } = event.dispatch;
        if (kind === 'autocomplete' && this.options.autocomplete !== true) return false;
        return this.options.filter?.({ kind, routeId }) !== true;
    }

    #startSpan(event: DispatchEvent): Span {
        const { dispatch } = event;
        const dispatching = event.phase === 'dispatch';
        const attributes: Attributes = { [ATTR.dispatchId]: dispatch.id };
        if (dispatching) Object.assign(attributes, this.#dispatchAttributes(dispatch));
        else {
            attributes[ATTR.phase] = event.phase;
            if (event.handler !== null) attributes[ATTR.handler] = event.handler;
        }

        // gateway dispatches start as roots: a span left active where the client emits would otherwise
        // parent every dispatch, and the trace would never end. on http they nest under the incoming
        // request span when one is active
        const parent: Context = dispatching && this.rootDispatches ? ROOT_CONTEXT : context.active();
        return this.tracer.startSpan(dispatching ? dispatch.routeId : event.phase, { attributes }, parent);
    }

    #dispatchAttributes(dispatch: DispatchEvent['dispatch']): Attributes {
        const attributes: Attributes = { [ATTR.route]: dispatch.routeId, [ATTR.fallback]: dispatch.fallback };
        if (dispatch.kind === 'event') attributes[ATTR.eventName] = dispatch.route;
        else attributes[ATTR.interactionKind] = dispatch.kind;
        return attributes;
    }

    #markFailed(span: Span, dispatchId: string, caught: unknown): void {
        span.setStatus({ code: SpanStatusCode.ERROR });
        span.setAttribute(ATTR.errorType, errorTypeOf(caught));
        writeExceptionRecord(span, dispatchId, caught);
    }
}
