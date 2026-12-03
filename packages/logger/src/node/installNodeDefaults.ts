import { Envapter } from 'envapt';

import { LoggerChannelRegistry } from '#src/LoggerChannelRegistry';

import { WinstonConsoleSink } from './WinstonConsoleSink';
import { WinstonFileSink } from './WinstonFileSink';

import type { LoggerConfig } from '@seedcord/types';

function configureForNode(config: LoggerConfig): void {
    const registry = LoggerChannelRegistry.instance;
    registry.setDefaultConsole(() => new WinstonConsoleSink());
    registry.configure(config);
}

/**
 * Installs the node defaults into the registry config layer. Dev is a console plus one combined file,
 * anything else is a console only. A node bot's `start()` calls this. After this call, a config without
 * `console` still prints through winston. The lines after a bot stops then keep the same format.
 *
 * @param overrides - A bot's `config.logger`. Omitted fields keep the node defaults.
 */
export function installNodeDefaults(overrides?: LoggerConfig): void {
    // the registry's default doesn't include a file sink because configure({}) runs at every dev teardown and would open a new log file
    const devFile = Envapter.isDevelopment ? new WinstonFileSink() : false;
    configureForNode({ ...overrides, file: overrides?.file ?? devFile });
}

/**
 * Installs only the node console sink. After this call, `configure` falls back to the same sink when a
 * config omits `console`.
 */
export function installNodeConsole(): void {
    configureForNode({});
}
