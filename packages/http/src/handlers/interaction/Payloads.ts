import type { SelectInteraction } from './components/SelectMenuHandler';
import type { InteractionKind } from '@seedcord/core';
import type {
    APIApplicationCommandAutocompleteInteraction,
    APIChatInputApplicationCommandInteraction,
    APIMessageApplicationCommandInteraction,
    APIMessageChannelSelectInteractionData,
    APIMessageComponentButtonInteraction,
    APIMessageComponentMenuActionItemInteraction,
    APIMessageMentionableSelectInteractionData,
    APIMessageRoleSelectInteractionData,
    APIMessageStringSelectInteractionData,
    APIMessageUserSelectInteractionData,
    APIModalSubmitInteraction,
    APIUserApplicationCommandInteraction
} from 'discord-api-types/v10';

/** @internal */
export interface Payloads {
    readonly [InteractionKind.Autocomplete]: APIApplicationCommandAutocompleteInteraction;
    readonly [InteractionKind.Slash]: APIChatInputApplicationCommandInteraction;
    readonly [InteractionKind.Button]: APIMessageComponentButtonInteraction;
    readonly [InteractionKind.Modal]: APIModalSubmitInteraction;
    readonly [InteractionKind.StringMenu]: SelectInteraction<APIMessageStringSelectInteractionData>;
    readonly [InteractionKind.UserMenu]: SelectInteraction<APIMessageUserSelectInteractionData>;
    readonly [InteractionKind.RoleMenu]: SelectInteraction<APIMessageRoleSelectInteractionData>;
    readonly [InteractionKind.ChannelMenu]: SelectInteraction<APIMessageChannelSelectInteractionData>;
    readonly [InteractionKind.MentionableMenu]: SelectInteraction<APIMessageMentionableSelectInteractionData>;
    readonly [InteractionKind.MenuActionItem]: APIMessageComponentMenuActionItemInteraction;
    readonly [InteractionKind.MessageContextMenu]: APIMessageApplicationCommandInteraction;
    readonly [InteractionKind.UserContextMenu]: APIUserApplicationCommandInteraction;
}
