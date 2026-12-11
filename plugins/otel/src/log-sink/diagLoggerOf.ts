import { mapValues } from 'es-toolkit';

import type { DiagLogFunction, DiagLogger } from '@opentelemetry/api';
import type { Logger } from '@seedcord/logger';

let writing = false;

// true during OtelLogSink.onLog for a diagnostic line because the logger calls each sink synchronously
export function isWritingDiagnostic(): boolean {
    return writing;
}

// otel's verbose lines go to trace because seedcord's logger doesn't have a verbose level
const LEVELS = {
    error: 'error',
    warn: 'warn',
    info: 'info',
    debug: 'debug',
    verbose: 'trace'
} as const satisfies Record<keyof DiagLogger, keyof Logger>;

function writeDiagnostic(write: () => void): void {
    writing = true;
    try {
        write();
    } finally {
        writing = false;
    }
}

export function diagLoggerOf(logger: Logger): DiagLogger {
    return mapValues(
        LEVELS,
        (level): DiagLogFunction =>
            (message, ...args) =>
                writeDiagnostic(() => logger[level](message, ...args))
    );
}
