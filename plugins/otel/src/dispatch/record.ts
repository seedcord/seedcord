import { context, trace } from '@opentelemetry/api';

import { errorTypeOf, markFailed } from '#src/dispatch/markFailed';
import { SCOPE } from '#src/plugin/names';

import type { Attributes } from '@opentelemetry/api';
import type { Promisable } from 'type-fest';

/**
 * Times a piece of work (like a database query) in its own span under the active span. In a handler, that's
 * the handler's step. It returns what `fn` returns.
 *
 * @throws Whatever `fn` throws. Before it rethrows, it sets the span's status to ERROR and `error.type` to the error's class.
 *
 * @example
 * ```ts
 * const profile = await record('load profile', () => profiles.get(userId));
 * ```
 */
export async function record<Return>(name: string, fn: () => Promisable<Return>): Promise<Return> {
    const span = trace.getTracer(SCOPE).startSpan(name);
    try {
        return await context.with(trace.setSpan(context.active(), span), fn);
    } catch (caught) {
        markFailed(span, errorTypeOf(caught));
        throw caught;
    } finally {
        span.end();
    }
}

/** What `this.trace` gives a handler. Each call reads the span that's active at that moment. */
export interface TraceMember {
    /** Writes to the span that's active when you call it. Inside `record()`, that's the span `record()` started. */
    setAttributes(attributes: Attributes): void;
    /** {@inheritDoc record} */
    readonly record: typeof record;
}

export const traceMember: TraceMember = {
    setAttributes: (attributes) => trace.getActiveSpan()?.setAttributes(attributes),
    record
};
