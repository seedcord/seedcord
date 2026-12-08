import { context, logs, SeverityNumber } from '@opentelemetry/api';

import { ATTR } from '#src/plugin/names';

import type { ILogSink, LogRecord } from '@seedcord/types';

const SEVERITY = {
    error: SeverityNumber.ERROR,
    warn: SeverityNumber.WARN,
    info: SeverityNumber.INFO,
    debug: SeverityNumber.DEBUG,
    trace: SeverityNumber.TRACE
} satisfies Record<LogRecord['level'], SeverityNumber>;

/**
 * Writes each of seedcord's log lines as an OpenTelemetry log record. Add it to `sinks` in your bot's logger
 * config, or to one channel's `sinks`. Your logger config's levels and channels decide which lines it gets.
 *
 * The record gets the trace and span ids of the dispatch that logged the line. If you pass an error after the
 * message, like `logger.error('save failed', error)`, the record stores it as the exception.
 *
 * The sink writes to whichever logger provider is registered, the plugin's or your own SDK's. It works without
 * the plugin.
 *
 * @example
 * ```ts
 * new Seedcord({
 *     // ...
 *     logger: { sinks: [new OtelLogSink()] }
 * });
 * ```
 */
export class OtelLogSink implements ILogSink<'capture'> {
    /** Keeps the sink enabled while the dev terminal turns off console output. */
    public readonly kind = 'capture';

    public onLog(record: LogRecord): void {
        logs.getLogger(record.label).emit({
            timestamp: record.timestamp,
            severityNumber: SEVERITY[record.level],
            // the same spelling as the plugin's exception records
            severityText: record.level.toUpperCase(),
            body: record.message,
            exception: record.args?.find((arg) => Error.isError(arg)),
            attributes: { [ATTR.logChannel]: record.channel },
            context: context.active()
        });
    }
}
