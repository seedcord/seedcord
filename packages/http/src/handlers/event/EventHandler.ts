import { EventHandler as CoreEventHandler } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { WebhookEventName } from '@seedcord/core';

/**
 * Base class for a handler of the webhook events that Discord POSTs to your Event Webhooks URL.
 *
 * Pass the event name(s) as the generic, the same one(s) as `@RegisterEvent`. `this.event` is
 * `[data, sentAt]`: the event's data from Discord, and the time Discord sent it. On a handler registered
 * for several events, branch with `this.match`, keyed by event name.
 *
 * @typeParam Names - One or more names from {@link WebhookEvents}.
 *
 * @example
 * ```ts
 * \@RegisterEvent([WebhookEvents.ApplicationAuthorized])
 * class Installs extends EventHandler<typeof WebhookEvents.ApplicationAuthorized> {
 *     async execute() {
 *         const [data] = this.event;
 *         this.logger.info(`${data.user.username} added the app`);
 *     }
 * }
 * ```
 */
export abstract class EventHandler<in out Names extends WebhookEventName> extends CoreEventHandler<Names, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
