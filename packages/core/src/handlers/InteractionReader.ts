import { HostReader } from '@seedcord/types/internal';

import type { CoreBase } from '#interfaces/CoreBase';
import type { ComponentKind, InteractionKind, MenuKind, MiddlewareKind } from '#src/metadataKeys';
import type { HandlerLens } from './HandlerLens';

type Interaction<Lens extends HandlerLens, Kind extends InteractionKind> = Lens['interactions'][Kind];

// each transport's host supplies one. a handler class in core reads every field of its interaction
// through here because gateway hands it a discord.js object and http hands it the raw payload.
export interface InteractionReader<Lens extends HandlerLens> {
    user(interaction: Interaction<Lens, InteractionKind>): Lens['user'];
    // object because SlashHandler and AutocompleteHandler cast it to their registry-typed view
    options(interaction: Interaction<Lens, InteractionKind.Slash | InteractionKind.Autocomplete>): object;
    focused(interaction: Interaction<Lens, InteractionKind.Autocomplete>): { name: string; value: string };
    customId(interaction: Interaction<Lens, ComponentKind>): string;
    values(interaction: Interaction<Lens, MenuKind>): string[];
    selected(interaction: Interaction<Lens, MenuKind>): Lens['selected'];
    fields(interaction: Interaction<Lens, InteractionKind.Modal>): Lens['fields'];
    // false when a command opened the modal. ModalHandler's update and deferUpdate throw in that case.
    fromMessage(interaction: Interaction<Lens, InteractionKind.Modal>): boolean;
    userTarget(interaction: Interaction<Lens, InteractionKind.UserContextMenu>): Lens['targets']['user'];
    memberTarget(interaction: Interaction<Lens, InteractionKind.UserContextMenu>): Lens['targets']['member'];
    messageTarget(interaction: Interaction<Lens, InteractionKind.MessageContextMenu>): Lens['targets']['message'];
    // the reader copies core onto the context because a page loader can call Discord through it
    pageContext(interaction: Interaction<Lens, MiddlewareKind>, core: Lens['core']): Lens['pageContext'];
}

// CoreBase holds the reader as this type. both transports' readers fit it because a never parameter
// accepts any method's argument and an unknown result accepts any return.
export type AnyInteractionReader = Readonly<
    Record<keyof InteractionReader<HandlerLens>, (...args: never[]) => unknown>
>;

export function readerFor<Lens extends HandlerLens>(core: CoreBase): InteractionReader<Lens> {
    // justified: TS can't tie a host's reader to the lens of the class calling this. the cast holds
    // because a host's dispatcher only builds classes that read through that host's lens.
    return core[HostReader] as InteractionReader<Lens>;
}
