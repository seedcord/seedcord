import {
    EventMetadataKey,
    EventMiddlewareMetadataKey,
    HandlerTransport,
    InteractionMetadataKey,
    InteractionMiddlewareMetadataKey
} from '#src/metadataKeys';

import { EventHandler } from './event/EventHandler';
import { EventMiddleware } from './event/EventMiddleware';
import { AutocompleteHandler } from './interaction/AutocompleteHandler';
import { InteractionHandler } from './interaction/InteractionHandler';
import { InteractionMiddleware } from './interaction/InteractionMiddleware';

import type { Transport } from '#src/plugin/options';
import type { AbstractConstructor } from 'type-fest';

// both transports load the same classes because every dispatcher checks against this one table
const ROLES = {
    interaction: { key: InteractionMetadataKey, bases: [InteractionHandler, AutocompleteHandler] },
    interactionMiddleware: { key: InteractionMiddlewareMetadataKey, bases: [InteractionMiddleware] },
    event: { key: EventMetadataKey, bases: [EventHandler] },
    eventMiddleware: { key: EventMiddlewareMetadataKey, bases: [EventMiddleware] }
} satisfies Record<string, { key: symbol; bases: readonly AbstractConstructor<object, never[]>[] }>;

type HandlerRole = keyof typeof ROLES;

/** @internal Whether `value` is a registered class of `role` that a `transport` bot can run. */
export function isHandlerFor(value: unknown, transport: Transport, role: HandlerRole): boolean {
    const { key, bases } = ROLES[role];
    if (typeof value !== 'function' || !Reflect.hasMetadata(key, value)) return false;
    const Handler = bases.find((Base) => value.prototype instanceof Base);
    if (!Handler) return false;
    // safe because the instanceof above proves value extends Handler
    const bound = (value as typeof Handler)[HandlerTransport];
    return bound === undefined || bound === transport;
}
