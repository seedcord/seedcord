// seedcord dev asks you to quit when you save this file or ./preloadClock.ts
import { startedAt } from './preloadClock';

Reflect.set(globalThis, Symbol.for('mock-gateway.preloadedAt'), startedAt);
