import { DefaultRestOptions } from '@discordjs/rest';

import { storePreloaded } from '#src/plugin/Preloaded';
import { Signals } from '#src/plugin/Signals';
import { RestSpans } from '#src/rest/RestSpans';
import { serverPlatform } from '#src/server/serverPlatform';

// the endpoints come from otel's env vars because seedcord imports this before bot.ts attaches the plugin
storePreloaded({
    signals: Signals.start({}, serverPlatform.providers),
    // traces are always on here because attach() rejects traces: false while the preload runs
    rest: new RestSpans(DefaultRestOptions.api, true)
});
