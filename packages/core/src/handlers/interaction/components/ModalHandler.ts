import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { readerFor } from '#src/handlers/InteractionReader';

import { ComponentHandler } from './ComponentHandler';

import type { ComponentKindBrand } from '#decorators/brands';
import type { HandlerLens, SharedLens } from '#src/handlers/HandlerLens';
import type { InteractionKind } from '#src/metadataKeys';
import type { AnyCustomId } from '@seedcord/custom-id';
import type { ReplyResponse } from '@seedcord/types';

/**
 * Extend this in a plugin whose modal handler runs on both transports. A bot extends its own transport's
 * `ModalHandler`.
 *
 * Pass the same custom ID definitions to `@ModalRoute` and to the generic. On both transports
 * `this.fields` has `getTextInputValue`.
 *
 * @typeParam Defs - The custom ID definitions this handler decodes, e.g. `[typeof ConfigId]`.
 * @typeParam Lens - The transport types this handler reads through. Each transport's class sets its own.
 * A plugin gets {@link SharedLens} by default. That default lets one class run on both transports.
 */
export abstract class ModalHandler<
    Defs extends readonly AnyCustomId[],
    Lens extends HandlerLens = SharedLens
> extends ComponentHandler<Lens['interactions'][InteractionKind.Modal], Defs, Lens> {
    // @ModalRoute reads this to reject a handler of another kind
    /** @internal */
    declare readonly [ComponentKindBrand]?: InteractionKind.Modal;

    #fields?: Lens['fields'];

    /** The values that the user submitted, read by each input's custom ID. */
    protected get fields(): Lens['fields'] {
        this.#fields ??= readerFor<Lens>(this.core).fields(this.event);
        return this.#fields;
    }

    /**
     * Rewrite the message that this modal came from. A modal comes from a message only when a component on
     * it opened the modal.
     *
     * @throws A **SeedcordError** with `ReplyUpdateWithoutSource` when a slash or context menu command opened the modal.
     */
    protected override update(response: ReplyResponse<Lens['native']> | string): Promise<Lens['message']> {
        this.ensureSourceMessage('update');
        return super.update(response);
    }

    /**
     * Acknowledge the submit without changing the message that this modal came from.
     *
     * @throws A **SeedcordError** with `ReplyUpdateWithoutSource` when a slash or context menu command opened the modal.
     */
    protected override deferUpdate(): Promise<void> {
        this.ensureSourceMessage('deferUpdate');
        return super.deferUpdate();
    }

    // discord omits the message when a command opened the modal
    private ensureSourceMessage(method: string): void {
        if (readerFor<Lens>(this.core).fromMessage(this.event)) return;
        throw new SeedcordError(SeedcordErrorCode.ReplyUpdateWithoutSource, [method, this.dispatch.routeId]);
    }
}
