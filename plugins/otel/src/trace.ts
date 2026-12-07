import { context, metrics, SpanStatusCode, trace } from '@opentelemetry/api';

import { errorTypeOf, writeExceptionRecord } from './exceptionRecord';
import { ATTR, SCOPE } from './names';

import type { Attributes, Meter, Span, SpanOptions, Tracer } from '@opentelemetry/api';

/** The tracer a bot's own spans come from, and the one this plugin's spans came from. */
export function getTracer(): Tracer {
    return trace.getTracer(SCOPE);
}

/** The meter behind the plugin's own counters. A bot's own counters and histograms export through it too. */
export function getMeter(): Meter {
    return metrics.getMeter(SCOPE);
}

/** Starts a span under whatever is active. Outside a handler it starts its own trace. */
export function startSpan(name: string, options?: SpanOptions): Span {
    return getTracer().startSpan(name, options, context.active());
}

/**
 * Runs `fn` in a child span of the active span and returns what it returns. When `fn` throws, the
 * child span ends with status ERROR plus `error.type`, the plugin writes an exception record tied to
 * it, and the throw reaches your caller.
 */
export async function record<Return>(name: string, fn: () => Return | Promise<Return>): Promise<Return> {
    const span = startSpan(name);
    try {
        return await context.with(trace.setSpan(context.active(), span), fn);
    } catch (caught) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        span.setAttribute(ATTR.errorType, errorTypeOf(caught));
        writeExceptionRecord(span, activeDispatchId(), caught);
        throw caught;
    } finally {
        span.end();
    }
}

/** What `this.trace` offers inside a handler. Both members read the active span on each call. */
export class TraceHelper {
    /** Sets attributes on the span the handler runs in, the phase span. Nothing happens without one. */
    public setAttributes(attributes: Attributes): void {
        trace.getSpan(context.active())?.setAttributes(attributes);
    }

    /** Runs `fn` in a child span of the active span and rethrows after recording the error. */
    public record<Return>(name: string, fn: () => Return | Promise<Return>): Promise<Return> {
        return record(name, fn);
    }
}

// one instance serves every dispatch because both members read the active span on each call
const traceHelper = new TraceHelper();

/** The `this.trace` dispatch member. */
export function traceMember(): TraceHelper {
    return traceHelper;
}

// the hook writes the dispatch id on every span it starts. reading that attribute off the active
// span tells the record which dispatch it came from
function activeDispatchId(): string | null {
    const span = trace.getSpan(context.active());
    if (span === undefined || !('attributes' in span)) return null;
    // justified: the in-check proved the field is there, and the value is a span attribute
    const id = (span.attributes as Record<string, unknown>)[ATTR.dispatchId];
    return typeof id === 'string' ? id : null;
}
