import { env } from 'cloudflare:workers';

import { D1Driver, Seedcord } from '@seedcord/http';
import { I18n } from '@seedcord/plugin-i18n';
import { Otel } from '@seedcord/plugin-otel';

import { PingCounter } from './plugins/PingCounter';

export default new Seedcord({
    bot: {
        interactions: {
            path: './handlers'
        },
        commands: {
            path: './commands'
        }
    },
    botColor: '#fe565a',
    kv: new D1Driver(env.DB)
})
    .attach('pings', PingCounter)
    .attach('i18n', I18n, { path: './locales' })
    .attach('otel', Otel);
