import { EventHandler as CoreEventHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { GatewayEventName } from '#src/handlers/interactionTypes';

/**
 * Base class for a Discord client event handler.
 *
 * Pass the event name(s) as the generic, the same one(s) as `@RegisterEvent`. On a single-event handler, read
 * `this.event` (the payload tuple) directly. On a handler registered for several events, branch with `this.match`,
 * keyed by event name. TypeScript can't read a union of payload tuples by position.
 *
 * @typeParam Names - One or more `ClientEvents` keys, e.g. `Events.MessageCreate` or `Events.MessageCreate | Events.MessageUpdate`.
 * It also takes `WebhookEvents.ApplicationAuthorized` and `WebhookEvents.ApplicationDeauthorized`. Discord POSTs those two to your web server.
 *
 * @example
 * ```ts
 * \@RegisterEvent([Events.MessageCreate], [Events.MessageUpdate])
 * class PingPong extends EventHandler<Events.MessageCreate | Events.MessageUpdate> {
 *     async execute() {
 *         await this.match({
 *             [Events.MessageCreate]: (message) => message.reply('pong'),
 *             [Events.MessageUpdate]: (_oldMessage, edited) => edited.reply('pong')
 *         });
 *     }
 * }
 * ```
 */
export abstract class EventHandler<in out Names extends GatewayEventName> extends CoreEventHandler<Names, GatewayLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
