import { SpanStatusCode } from '@opentelemetry/api';

import { ATTR } from '#src/plugin/names';

import type { Span } from '@opentelemetry/api';

export function errorTypeOf(caught: unknown): string {
    return Error.isError(caught) ? caught.constructor.name : typeof caught;
}

// doesn't write an exception record. BusBridge writes it from the fault keys because they have the origin and user ids
export function markFailed(span: Span, caught: unknown): void {
    span.setStatus({ code: SpanStatusCode.ERROR });
    span.setAttribute(ATTR.errorType, errorTypeOf(caught));
}
