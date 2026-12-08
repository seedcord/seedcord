import { SpanStatusCode } from '@opentelemetry/api';
import { describe, expect, it } from 'vite-plus/test';

import { record } from '#src/dispatch/record';
import { boot } from '#tests/utils/bot';

describe('record', () => {
    it('runs the function in a span under the handler and returns its value', async () => {
        await using bot = await boot();
        let returned: number | undefined;

        await bot.dispatch({
            steps: [
                {
                    phase: 'handler',
                    run: async () => {
                        returned = await record('load profile', () => Promise.resolve(7));
                    }
                }
            ]
        });

        const spans = bot.spans();
        const handler = spans.find((span) => span.name === 'handler');
        const recorded = spans.find((span) => span.name === 'load profile');
        expect(returned).toBe(7);
        expect(recorded?.parentSpanContext?.spanId).toBe(handler?.spanContext().spanId);
        expect(recorded?.status.code).toBe(SpanStatusCode.UNSET);
    });

    it('marks its span failed and rethrows the same error', async () => {
        await using bot = await boot();
        const error = new RangeError('too many rows');

        await expect(record('load profile', () => Promise.reject(error))).rejects.toBe(error);

        const [span] = bot.spans();
        expect(span?.status.code).toBe(SpanStatusCode.ERROR);
        expect(span?.attributes['error.type']).toBe('RangeError');
    });
});
