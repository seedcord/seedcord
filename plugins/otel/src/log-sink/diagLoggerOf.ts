import { mapValues } from 'es-toolkit/object/mapValues';

import type { DiagLogFunction, DiagLogger } from '@opentelemetry/api';
import type { Logger } from '@seedcord/logger';

let writing = false;

// OtelLogSink.onLog checks this. it only works because the logger calls each sink synchronously
export function isWritingDiagnostic(): boolean {
    return writing;
}

const LEVELS = {
    error: 'error',
    warn: 'warn',
    info: 'info',
    debug: 'debug',
    // trace is verbose in seedcord's logger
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
