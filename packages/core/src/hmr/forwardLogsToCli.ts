import { format } from 'node:util';

import { LoggerChannelRegistry } from '@seedcord/logger';
import { CONSOLE_LEVEL, consoleRecord, routeConsole, traceError } from '@seedcord/logger/internal';

import { toDevLogLine } from './wire';

import type { ConsoleMethod } from '@seedcord/logger/internal';

// workerd's Console prints the arguments of these and nothing for group, count or time
const WORKER_ROUTED = [
    'debug',
    'dir',
    'dirxml',
    'error',
    'info',
    'log',
    'table',
    'trace',
    'warn'
] as const satisfies readonly ConsoleMethod[];

// don't move these to the dev channel. the CLI never receives what the worker sends there while bot.ts is still loading
export function forwardLogsToCli(): void {
    const registry = LoggerChannelRegistry.instance;
    // eslint-disable-next-line no-console -- console is the transport
    const print = console.log.bind(console);
    registry.installSink({ kind: 'capture', onLog: (record) => print(toDevLogLine(record)) }, { muteConsole: true });
    routeConsole(WORKER_ROUTED, (method, args, invoked) => {
        const level = CONSOLE_LEVEL[method];
        if (method === 'trace') {
            registry.dispatch(consoleRecord(level, '', [traceError(format(...args), invoked)]));
            return;
        }
        const [first, ...rest] = args;
        registry.dispatch(
            typeof first === 'string' ? consoleRecord(level, first, rest) : consoleRecord(level, '', args)
        );
    });
}
