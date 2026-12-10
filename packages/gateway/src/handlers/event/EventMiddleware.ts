import { EventMiddleware as CoreEventMiddleware } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { GatewayLens } from '#handlers/GatewayLens';
import type { GatewayEventName } from '#src/handlers/interactionTypes';

/**
 * Base class for Discord event middleware.
 *
 * Middleware runs before event handlers and can stop the event by throwing a `Silence`. It doesn't take a
 * `match` because it runs the same for every event it is registered for. Specify a single event in the
 * generic and `{ events }` to read `this.event` fully typed. If you span several events (or omit `{ events }` for
 * a catchall), `this.event` narrows to `never`. Read `this.route` there, for work that doesn't depend on the
 * payload shape.
 *
 * @typeParam Names - One or more `ClientEvents` keys or gateway webhook events. Defaults to every event (catchall).
 */
export abstract class EventMiddleware<
    in out Names extends GatewayEventName = GatewayEventName
> extends CoreEventMiddleware<Names, GatewayLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'gateway';
}
