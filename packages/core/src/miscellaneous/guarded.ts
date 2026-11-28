import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { requestScope } from '#src/requestScope';

// a counter because HmrManager runs every listener's onHmr at once.
// cloudflare's module runner evaluates the saved file in a separate durable object call. AsyncLocalStorage would fit better, but its store doesn't carry into that call
let reloadsRunning = 0;

// the saved file throws if it reads an accessor at its top level, like it does on a fresh start. otherwise it loads fine in dev and only throws on the next deploy
export async function asIfBeforeStartup<Loaded>(load: () => Promise<Loaded>): Promise<Loaded> {
    reloadsRunning++;
    try {
        return await load();
    } finally {
        reloadsRunning--;
    }
}

// every interaction, event and web request runs inside requestScope. handlers still get the emoji or command id while seedcord dev imports a saved file
function readsDuringReload(): boolean {
    return reloadsRunning > 0 && requestScope.getStore() === undefined;
}

// null prototype because a plain object treats a __proto__ key as its prototype and doesn't store it
export function accessorStore<Value>(): Record<string, Value> {
    return Object.create(null) as Record<string, Value>;
}

// the accessor's Proxy wraps this exact object. a new object would leave the Proxy reading the old one
export function clearStore(store: Record<string, unknown>): void {
    for (const key of Object.keys(store)) Reflect.deleteProperty(store, key);
}

// handler modules import before startup fills the record. a plain object returns undefined there. a message prints undefined as an empty string
export function guardedAccessor<Value>(accessor: string, storage: Record<string, Value>): Record<string, Value> {
    return new Proxy(storage, {
        get(target, key, receiver): unknown {
            if (typeof key !== 'string') return Reflect.get(target, key, receiver);
            // hasOwn since `in` walks the prototype and would read a key like `constructor` as resolved
            if (Object.hasOwn(target, key) && !readsDuringReload()) return Reflect.get(target, key, receiver);
            throw new SeedcordError(SeedcordErrorCode.CoreAccessorUnresolved, [accessor, key]);
        }
    });
}
