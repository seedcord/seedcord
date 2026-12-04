import { REST } from '@discordjs/rest';
import { PluginHost } from '@seedcord/core/plugin';
import { validateDiscordToken } from '@seedcord/errors/internal';
import { HostReader } from '@seedcord/types/internal';

import { httpReader } from '#handlers/httpReader';
import { edgeRestOptions, edgeShutdown } from '#src/edge/defaults';

import type { HttpConfig } from '#interfaces/Config';
import type { Core } from '#interfaces/Core';

class TestCore extends PluginHost<'http', 'edge'> implements Core {
    public readonly rest: REST;
    public readonly startup: Core['startup'] = { addTask: () => undefined };
    public readonly shutdown = edgeShutdown;
    public readonly url = new URL('https://bot.test/');
    public readonly [HostReader] = httpReader;

    constructor(
        public readonly config: HttpConfig,
        private readonly token: string
    ) {
        PluginHost.release();
        super('http', 'edge', config.kv);
        this.rest = new REST(edgeRestOptions(config.bot.restOptions)).setToken(token);
    }

    public get applicationId(): string {
        return validateDiscordToken(this.token).applicationId;
    }
}

export function testCore(config: HttpConfig, token: string): Core {
    return new TestCore(config, token);
}
