import { EventMiddleware as CoreEventMiddleware } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { WebhookEventName } from '@seedcord/core';

/**
 * Base class for webhook event middleware. It runs before the event handlers and can stop the event by
 * throwing a `Silence`.
 *
 * Pass one event in the generic and in `{ events }` to read `this.event` fully typed. On a middleware
 * for several events, or one without `{ events }` that runs on all of them, `this.event` is `never`.
 * Read `this.route` there.
 *
 * @typeParam Names - One or more names from {@link WebhookEvents}. Defaults to every webhook event.
 */
export abstract class EventMiddleware<
    in out Names extends WebhookEventName = WebhookEventName
> extends CoreEventMiddleware<Names, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
