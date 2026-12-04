import { REST } from '@discordjs/rest';
import { HostReader } from '@seedcord/types/internal';

import { PluginHost } from '#src/plugin/PluginHost';
import { unusedReader } from '#tests/utils/unusedReader';

import type { Runtime, Transport } from '#src/plugin/options';
import type { Config } from '@seedcord/types';

export class TestPluginHost<BotT extends Transport = 'gateway', BotRt extends Runtime = 'server'> extends PluginHost<
    BotT,
    BotRt
> {
    // justified: attach never reads config
    public readonly config = {} as Config;
    public readonly rest = new REST();
    public readonly applicationId = 'app-1';
    public readonly url = new URL('https://bot.test/');
    public readonly [HostReader] = unusedReader;

    constructor(transport?: BotT, runtime?: BotRt, driver?: Config['kv']) {
        PluginHost.release();
        // justified: the fallbacks are the class's default type arguments
        super(transport ?? ('gateway' as BotT), runtime ?? ('server' as BotRt), driver);
    }
}
