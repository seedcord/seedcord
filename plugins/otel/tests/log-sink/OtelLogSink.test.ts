import { SeverityNumber } from '@opentelemetry/api';
import { InteractionKind } from '@seedcord/core';
import { describe, expect, it } from 'vite-plus/test';

import { OtelLogSink } from '#src/log-sink/OtelLogSink';
import { boot } from '#tests/utils/bot';

import type { LogRecord } from '@seedcord/types';

const LINE: LogRecord = {
    level: 'warn',
    message: 'slow gate',
    label: 'Gates',
    channel: 'gates',
    timestamp: 1_700_000_000_000
};

describe('OtelLogSink', () => {
    it('writes a log line as a record with its level, label, and channel', async () => {
        await using bot = await boot();

        new OtelLogSink().onLog(LINE);
        // the plugin's own diagnostics use this label. a bot's logger can pick it too
        new OtelLogSink().onLog({ ...LINE, label: 'OpenTelemetry' });

        const [record, sameLabel] = bot.records();
        expect(record?.body).toBe('slow gate');
        expect(record?.severityNumber).toBe(SeverityNumber.WARN);
        expect(record?.instrumentationScope.name).toBe('Gates');
        expect(record?.attributes).toMatchObject({ 'seedcord.log.channel': 'gates' });
        expect(sameLabel?.instrumentationScope.name).toBe('OpenTelemetry');
    });

    it('stores the first error after the message as the exception', async () => {
        await using bot = await boot();
        const error = new TypeError('no such row');

        new OtelLogSink().onLog({ ...LINE, level: 'error', args: [{ id: 1 }, error] });

        expect(bot.records()[0]?.attributes).toMatchObject({
            'exception.type': 'TypeError',
            'exception.message': 'no such row',
            'exception.stacktrace': error.stack
        });
    });

    it('ties the record to the span that was active when the line was logged', async () => {
        await using bot = await boot();

        await bot.dispatch({ execute: () => Promise.resolve(new OtelLogSink().onLog(LINE)) });

        const handler = bot.spans().find((span) => span.name === 'handler');
        expect(bot.records()[0]?.spanContext?.spanId).toBe(handler?.spanContext().spanId);
    });

    it("logs a line for a dispatch that the plugin doesn't trace", async () => {
        await using bot = await boot();

        await bot.dispatch({
            kind: InteractionKind.Autocomplete,
            execute: () => Promise.resolve(new OtelLogSink().onLog(LINE))
        });

        expect(bot.spans()).toEqual([]);
        expect(bot.records()[0]?.body).toBe('slow gate');
    });
});
