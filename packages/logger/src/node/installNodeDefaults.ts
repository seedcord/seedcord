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
 * `console` prints through winston, so lines logged after the bot stops keep the winston format.
 *
 * @param overrides - A bot's `config.logger`. Omitted fields keep the node defaults.
 */
export function installNodeDefaults(overrides?: LoggerConfig): void {
    // this function adds the dev file because every dev teardown runs configure({}). the registry default would start a new file each time
    configureForNode({
        ...overrides,
        file: overrides?.file ?? (Envapter.isDevelopment ? new WinstonFileSink() : false)
    });
}

/**
 * Installs only the node console sink. After this call, `configure` falls back to the same sink when a
 * config omits `console`.
 */
export function installNodeConsole(): void {
    configureForNode({});
}
