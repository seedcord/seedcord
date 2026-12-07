import { startSignals } from './providers';
import { registerRestInstrumentation } from './restSpans';

// the entry `preload: ['@seedcord/plugin-otel/preload']` imports before the bot loads. the
// plugin's init() finds these providers through otel's globals and reuses them, and a bot never
// imports this entry itself. no options reach a preload: endpoints come from otel's env vars and
// each signal writes to the console otherwise
startSignals();
registerRestInstrumentation();
