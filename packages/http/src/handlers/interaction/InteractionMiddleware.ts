import { InteractionMiddleware as CoreInteractionMiddleware } from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { MiddlewareKind } from '@seedcord/core';

/**
 * Base class for interaction middleware on the HTTP transport.
 *
 * Middleware runs after the dispatcher builds the handler and before the gates. It replies through the
 * handler's own sender. A reply from middleware then counts as the handler's first reply. Write the kinds
 * twice, in the generic and in `{ kinds }`. Several kinds give `this.event` a union. Narrow it on `type`
 * and `data.component_type`. A catchall reads every repliable kind.
 *
 * @typeParam Kind - One or more {@link InteractionKind} members. Defaults to every repliable kind.
 *
 * @example
 * ```ts
 * \@RegisterInteractionMiddleware({ kinds: [InteractionKind.Button] })
 * class Audit extends InteractionMiddleware<InteractionKind.Button> {
 *     async execute() {
 *         this.logger.info(this.event.data.custom_id);
 *     }
 * }
 * ```
 */
export abstract class InteractionMiddleware<
    in out Kind extends MiddlewareKind = MiddlewareKind
> extends CoreInteractionMiddleware<Kind, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
