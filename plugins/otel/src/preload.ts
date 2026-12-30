import { DefaultRestOptions } from '@discordjs/rest';

import { storePreloaded } from '#src/plugin/Preloaded';
import { Signals } from '#src/plugin/Signals';
import { serverPlatform } from '#src/server/serverPlatform';
import { UndiciSpans } from '#src/undici/UndiciSpans';

// only otel's env vars can configure the providers here because seedcord imports this before bot.ts attaches the plugin
const signals = await Signals.start({}, serverPlatform.providers);
storePreloaded({ signals, undici: new UndiciSpans(DefaultRestOptions.api, signals.on) });
