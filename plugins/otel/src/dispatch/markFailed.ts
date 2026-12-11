import { SpanStatusCode } from '@opentelemetry/api';

import { ATTR } from '#src/plugin/names';

import type { Span } from '@opentelemetry/api';

export function errorTypeOf(caught: unknown): string {
    return Error.isError(caught) ? caught.constructor.name : typeof caught;
}

// leaves the exception record to BusBridge because it reads the origin and user ids from the fault keys
export function markFailed(span: Span, errorType: string): void {
    span.setStatus({ code: SpanStatusCode.ERROR });
    span.setAttribute(ATTR.errorType, errorType);
}
