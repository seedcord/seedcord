import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';

import { EventMiddlewareMetadataKey } from '#src/metadataKeys';

import type { EventMiddleware } from '#src/handlers/event/EventMiddleware';
import type { EventName, HandlerLens } from '#src/handlers/HandlerLens';
import type { Constructor, NonEmptyTuple } from 'type-fest';

/** A middleware for every event can call `@RegisterEventMiddleware()` bare because every field is optional. */
export interface EventMiddlewareOptions<Names extends NonEmptyTuple<string>> {
    /**
     * Restrict this middleware to certain events. List the same events in the `EventMiddleware` generic,
     * or TypeScript reports an error at the decorator. Omit it to run on every event.
     */
    readonly events?: Names;
    /**
     * Lower runs earlier. Two middleware sharing a priority run in registration order.
     *
     * @defaultValue 0
     */
    readonly priority?: number;
}

/** @internal */
export interface EventMiddlewareMetadata<Name extends string = string> {
    readonly priority: number;
    readonly events?: readonly Name[];
}

// each transport's @RegisterEventMiddleware calls this. the lens it passes types the event names.
export function registerEventMiddleware<Lens extends HandlerLens, const Names extends NonEmptyTuple<EventName<Lens>>>(
    options: EventMiddlewareOptions<Names>
) {
    return function (ctor: Constructor<EventMiddleware<Names[number], Lens>>): void {
        const priority = Number(options.priority ?? 0);
        if (!Number.isFinite(priority)) {
            throw new SeedcordTypeError(SeedcordErrorCode.DecoratorInvalidMiddlewarePriority, [
                ctor.name,
                String(options.priority)
            ]);
        }
        if (options.events?.length === 0) {
            throw new SeedcordTypeError(SeedcordErrorCode.DecoratorEmptyMiddlewareFilter, [ctor.name, 'events']);
        }

        const metadata: EventMiddlewareMetadata = {
            priority,
            ...(options.events && { events: options.events })
        };

        Reflect.defineMetadata(EventMiddlewareMetadataKey, metadata, ctor);
    };
}

export function eventMiddlewareMetaOf<Name extends string>(
    constructor: object
): EventMiddlewareMetadata<Name> | undefined {
    const saved: unknown = Reflect.getMetadata(EventMiddlewareMetadataKey, constructor);
    // justified: the transport's decorator wrapper checked these names against Name when it stored them
    return saved as EventMiddlewareMetadata<Name> | undefined;
}
