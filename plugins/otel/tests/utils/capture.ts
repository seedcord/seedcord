import type { Context } from '@opentelemetry/api';
import type { ReadableSpan, Span, SpanProcessor } from '@opentelemetry/sdk-trace';

/** A span processor the test reads back through, standing in for a bot's own exporter. */
export class CapturingSpanProcessor implements SpanProcessor {
    public readonly spans: ReadableSpan[] = [];

    public onStart(_span: Span, _parentContext: Context): void {}

    public onEnd(span: ReadableSpan): void {
        this.spans.push(span);
    }

    public forceFlush(): Promise<void> {
        return Promise.resolve();
    }

    public shutdown(): Promise<void> {
        this.spans.length = 0;
        return Promise.resolve();
    }
}
