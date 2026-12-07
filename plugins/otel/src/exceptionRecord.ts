import { context, logs, SeverityNumber, trace } from '@opentelemetry/api';

import { ATTR, SCOPE } from './names';

import type { Attributes, Span } from '@opentelemetry/api';

/** The `error.type` value otel's conventions ask for: the error's class, or the thrown value's kind. */
export function errorTypeOf(caught: unknown): string {
    return Error.isError(caught) ? caught.constructor.name : typeof caught;
}

/**
 * Writes an exception as a log record tied to `span`, or to the active context when the caller
 * passes `undefined`. OpenTelemetry is deprecating the span event API, and its guidance is to write
 * exceptions as logs. The plugin follows it: a failure writes a log record correlated with the span
 * instead of a span event.
 */
export function writeExceptionRecord(
    span: Span | undefined,
    dispatchId: string | null,
    caught: unknown,
    attributes: Attributes = {}
): void {
    const record: Attributes = { [ATTR.errorType]: errorTypeOf(caught), ...attributes };
    if (dispatchId !== null) record[ATTR.dispatchId] = dispatchId;

    // looked up per record: a fresh proxy reaches whatever logger provider registered, whenever it
    // registered, and emit runs only on failures
    logs.getLogger(SCOPE).emit({
        body: Error.isError(caught) ? caught.message : String(caught),
        severityNumber: SeverityNumber.ERROR,
        attributes: record,
        // the failed span's ids ride the record's context even after the span stops being active
        context: span === undefined ? context.active() : trace.setSpan(context.active(), span)
    });
}
