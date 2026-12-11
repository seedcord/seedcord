import { DefaultRestOptions } from '@discordjs/rest';

import { storePreloaded } from '#src/plugin/Preloaded';
import { Signals } from '#src/plugin/Signals';
import { serverPlatform } from '#src/server/serverPlatform';
import { UndiciSpans } from '#src/undici/UndiciSpans';

// only otel's env vars can set the endpoints here because seedcord imports this before bot.ts attaches the plugin
storePreloaded({
    signals: await Signals.start({}, serverPlatform.providers),
    // every signal is on because this file runs first and can't read attach()'s options
    undici: new UndiciSpans(DefaultRestOptions.api, { traces: true, metrics: true })
});
