import { GatedMetadataKey } from '#src/metadataKeys';

import type { AnyHandlerCtor } from '#src/handlers/BaseHandler';
import type { Gate, GateContextBase } from './Gate';
import type { FitAll } from './matching';
import type { NonEmptyTuple } from 'type-fest';

/**
 * Attaches gates to a handler. The gates run before `execute`. Every one has to pass.
 *
 * If a gate refuses, the handler stops. seedcord replies with the `Notice` the gate threw. A `Silence` stops
 * it without a reply.
 *
 * TypeScript reports an error at this line if a gate needs a context that the handler doesn't provide.
 * The message shows the gate and the handler kind. A button gate on a slash handler, an interaction gate on an
 * event handler, and any gate on an autocomplete handler are all compile errors.
 *
 * Place it above the route decorator.
 *
 * To let a handler run when any one of several gates passes, combine them with {@link or}. {@link and}
 * groups gates you reuse together.
 *
 * @example
 * ```ts
 * import { PermissionFlagsBits } from 'discord-api-types/v10';
 *
 * \@Gated(GuildOnly(), RequirePermissions([PermissionFlagsBits.ManageMessages]))
 * \@SlashRoute('purge')
 * class Purge extends SlashHandler<'purge'> {
 *     async execute() {
 *         // both gates passed, so this runs in a guild with a caller who can moderate this channel
 *     }
 * }
 * ```
 *
 * @typeParam Gates - The non-empty tuple of gates to run, in order, against the handler's context.
 * @typeParam TCtor - The decorated handler's constructor, checked against every gate's required context.
 * @param gates - One or more gates to attach, each ANDed so the handler runs only when all pass.
 * @param ctor - The handler class being decorated, rejected at compile time when a gate requires a context it doesn't have.
 *
 * @see {@link defineGate}
 * @see {@link defineEffectGate}
 * @decorator
 */
export function Gated<const Gates extends NonEmptyTuple<Gate<GateContextBase>>>(...gates: Gates) {
    // on a mismatch the TS error shows the gate
    return function <TCtor extends AnyHandlerCtor>(
        ctor: FitAll<TCtor, Gates> extends Gates ? TCtor : FitAll<TCtor, Gates>
    ): void {
        const existing = (Reflect.getMetadata(GatedMetadataKey, ctor) as readonly Gate[] | undefined) ?? [];
        Reflect.defineMetadata(GatedMetadataKey, [...existing, ...gates], ctor);
    };
}
