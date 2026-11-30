import { registerEvent } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { ValidNonInteractionKeys } from '#src/handlers/interactionTypes';
import type { EventSpec } from '@seedcord/core/handlers';

/**
 * Registers an event handler class with one or more Discord.js events.
 *
 * Associates the decorated class with the provided Discord client events for automatic registration and execution when those events are emitted.
 *
 * Supply any number of event tuples. Each tuple can include per event options.
 *
 * @typeParam Defs - The event tuples, each with a Discord.js ClientEvents key
 * @param defs - One or more tuples of [event, options]
 * @decorator
 * @example
 * ```ts
 * \@RegisterEvent([Events.MessageCreate])
 * class MessageHandler extends EventHandler<Events.MessageCreate> {
 *   async execute() {
 *     // Handle message creation
 *   }
 * }
 * ```
 *
 * @example
 * ```ts
 * \@RegisterEvent([Events.MessageCreate], [Events.MessageUpdate])
 * class MessageHandler extends EventHandler<Events.MessageCreate | Events.MessageUpdate> {
 *   async execute() {
 *     // Handle message creation or update
 *   }
 * }
 * ```
 *
 * @example
 * ```ts
 * \@RegisterEvent([Events.MessageCreate, { frequency: 'once' }], [Events.MessageUpdate])
 * class OneTimeMessageHandler extends EventHandler<Events.MessageCreate | Events.MessageUpdate> {
 *   async execute() {
 *     // Handle only the first message creation, and message update normally
 *   }
 * }
 * ```
 */
export function RegisterEvent<const Defs extends readonly EventSpec<ValidNonInteractionKeys>[]>(
    ...defs: Defs
): ReturnType<typeof registerEvent<GatewayLens, Defs>> {
    return registerEvent<GatewayLens, Defs>(defs);
}
