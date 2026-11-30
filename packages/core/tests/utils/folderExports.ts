import { Logger } from '@seedcord/logger';
import { vi } from 'vite-plus/test';

import type { MockInstance } from 'vite-plus/test';

export type TestUnit = new () => unknown;

export type LoggerSpy = Record<'debug' | 'info' | 'warn' | 'error', MockInstance>;

export function fakeLogger(): { logger: Logger; spies: LoggerSpy } {
    const logger = new Logger('FolderExports');
    // FolderExports writes its reload lines through withChannel('hmr'). The tests read them from these spies
    vi.spyOn(logger, 'withChannel').mockReturnValue(logger);
    vi.spyOn(logger.utils, 'registration').mockImplementation(() => undefined);
    const spies = {
        debug: vi.spyOn(logger, 'debug').mockImplementation(() => undefined),
        info: vi.spyOn(logger, 'info').mockImplementation(() => undefined),
        warn: vi.spyOn(logger, 'warn').mockImplementation(() => undefined),
        error: vi.spyOn(logger, 'error').mockImplementation(() => undefined)
    };
    return { logger, spies };
}

export function isUnit(val: unknown): val is TestUnit {
    return typeof val === 'function';
}
