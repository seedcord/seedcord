import { assertUniqueKeys } from '#src/decorators/assertUniqueKeys';
import { EventMetadataKey } from '#src/metadataKeys';

import type { EventHandler } from '#src/handlers/event/EventHandler';
import type { EventName, HandlerLens } from '#src/handlers/HandlerLens';
import type { EventFrequency } from '@seedcord/types';
import type { Constructor } from 'type-fest';

/** Settings for one event. Each tuple in `@RegisterEvent` can set its own. */
export interface RegisterEventOptions {
    /**
     * `'once'` runs the handler for the first matching event only. `'on'` runs it for every one.
     *
     * @defaultValue `'on'`
     */
    readonly frequency?: EventFrequency | undefined;
}

/** One `@RegisterEvent` argument. The tuple lets each event carry its own `frequency`. */
export type EventSpec<Name extends string> = readonly [event: Name, options?: RegisterEventOptions];

/** @internal */
export interface RegisterEventMetadataEntry<Name extends string = string> {
    readonly event: Name;
    readonly frequency: EventFrequency;
}

// each transport's @RegisterEvent calls this. the lens it passes types the event names.
export function registerEvent<Lens extends HandlerLens, const Defs extends readonly EventSpec<EventName<Lens>>[]>(
    defs: Defs
) {
    type Name = Defs[number][0];

    // this one constraint rejects a generic that lists more events or fewer than the decorator.
    // EventHandler is invariant in Names because match takes it as a parameter type.
    return function <HandlerCtor extends Constructor<EventHandler<Name, Lens>>>(constructor: HandlerCtor): void {
        const entries = defs.map<RegisterEventMetadataEntry<Name>>(([event, options]) => ({
            event,
            frequency: options?.frequency ?? 'on'
        }));
        assertUniqueKeys(
            '@RegisterEvent',
            constructor,
            entries.map((entry) => entry.event)
        );
        Reflect.defineMetadata(EventMetadataKey, entries, constructor);
    };
}

export function eventMetaOf<Name extends string>(constructor: object): readonly RegisterEventMetadataEntry<Name>[] {
    const saved: unknown = Reflect.getMetadata(EventMetadataKey, constructor);
    // justified: the transport's @RegisterEvent checked these names against Name when it stored them
    return saved as readonly RegisterEventMetadataEntry<Name>[];
}
