import { context, logs, SeverityNumber } from '@opentelemetry/api';

import { ATTR } from './names';

import type { LogRecord, ILogSink } from '@seedcord/types';

const SEVERITY: Record<LogRecord['level'], SeverityNumber> = {
    error: SeverityNumber.ERROR,
    warn: SeverityNumber.WARN,
    info: SeverityNumber.INFO,
    debug: SeverityNumber.DEBUG,
    trace: SeverityNumber.TRACE
};

/**
 * A sink for seedcord's logger that writes each log line as an OpenTelemetry log record. List it in
 * your logger config's `sinks`, or in one channel's `sinks`, like any other sink. The levels and
 * channels you already configured decide what reaches otel.
 *
 * Records reach whatever logger provider is registered, from this plugin or from your own setup, and
 * read their trace and span ids off the dispatch that wrote them. The logger removes a sink that
 * throws, and this sink swallows what `emit` throws to keep your other sinks alive.
 *
 * @example
 * ```ts
 * // seedcord.config.ts
 * logger: { sinks: [new OtelLogSink()] }
 * ```
 */
export class OtelLogSink implements ILogSink<'capture'> {
    /** `'capture'`: the dev terminal's console mute keeps this sink receiving records. */
    public readonly kind = 'capture' as const;

    public onLog(record: LogRecord): void {
        try {
            // looked up per record: a fresh proxy reaches whatever logger provider registered,
            // whenever it registered
            logs.getLogger(record.label).emit({
                timestamp: record.timestamp,
                severityNumber: SEVERITY[record.level],
                severityText: record.level,
                body: record.message,
                attributes: { [ATTR.logChannel]: record.channel },
                // the dispatch's span gives the record its trace when the line was written inside one
                context: context.active()
            });
        } catch {
            // the logger removes a throwing sink for the rest of the process
        }
    }
}
