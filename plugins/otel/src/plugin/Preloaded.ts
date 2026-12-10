import type { Signals } from '#src/plugin/Signals';
import type { UndiciSpans } from '#src/undici/UndiciSpans';

const SLOT = Symbol.for('@seedcord/plugin-otel:preloaded');

// seedcord dev loads a new copy of this package for each restarted bot. the slot still holds objects from
// the old copy. keep this a plain shape because an instanceof check against a class would fail
interface Preloaded {
    readonly signals: Signals;
    readonly undici: UndiciSpans;
}

export function storePreloaded(preloaded: Preloaded): void {
    Reflect.set(globalThis, SLOT, preloaded);
}

export function currentPreloaded(): Preloaded | undefined {
    // justified: only storePreloaded writes this slot, in any copy of this package
    return Reflect.get(globalThis, SLOT) as Preloaded | undefined;
}
