import type { InteractionKind } from '@seedcord/core';
import type {
    AutocompleteInteraction,
    ButtonInteraction,
    CacheType,
    ChannelSelectMenuInteraction,
    ChatInputCommandInteraction,
    MentionableSelectMenuInteraction,
    MenuActionItemInteraction,
    MessageContextMenuCommandInteraction,
    ModalSubmitInteraction,
    RoleSelectMenuInteraction,
    StringSelectMenuInteraction,
    UserContextMenuCommandInteraction,
    UserSelectMenuInteraction
} from 'discord.js';

/** @internal */
export interface Payloads<Cache extends CacheType = CacheType> {
    readonly [InteractionKind.Autocomplete]: AutocompleteInteraction<Cache>;
    readonly [InteractionKind.Slash]: ChatInputCommandInteraction<Cache>;
    readonly [InteractionKind.Button]: ButtonInteraction<Cache>;
    readonly [InteractionKind.Modal]: ModalSubmitInteraction<Cache>;
    readonly [InteractionKind.StringMenu]: StringSelectMenuInteraction<Cache>;
    readonly [InteractionKind.UserMenu]: UserSelectMenuInteraction<Cache>;
    readonly [InteractionKind.RoleMenu]: RoleSelectMenuInteraction<Cache>;
    readonly [InteractionKind.ChannelMenu]: ChannelSelectMenuInteraction<Cache>;
    readonly [InteractionKind.MentionableMenu]: MentionableSelectMenuInteraction<Cache>;
    readonly [InteractionKind.MenuActionItem]: MenuActionItemInteraction<Cache>;
    readonly [InteractionKind.MessageContextMenu]: MessageContextMenuCommandInteraction<Cache>;
    readonly [InteractionKind.UserContextMenu]: UserContextMenuCommandInteraction<Cache>;
}
