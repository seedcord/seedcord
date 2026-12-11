import { SeverityNumber } from '@opentelemetry/api';

import type { LogRecord as ApiLogRecord } from '@opentelemetry/api';
import type { LogRecord } from '@seedcord/types';

const SEVERITY = {
    error: SeverityNumber.ERROR,
    warn: SeverityNumber.WARN,
    info: SeverityNumber.INFO,
    debug: SeverityNumber.DEBUG,
    trace: SeverityNumber.TRACE
} satisfies Record<LogRecord['level'], SeverityNumber>;

export function severityOf(level: LogRecord['level']): Pick<ApiLogRecord, 'severityNumber' | 'severityText'> {
    return { severityNumber: SEVERITY[level], severityText: level.toUpperCase() };
}
