// local stub of seedcord's component wrappers. importing the real `seedcord` here would cycle with
// eslint-config's dependency on the plugin.
import {
    ActionRowBuilder,
    ButtonBuilder,
    ContainerBuilder,
    ContextMenuCommandBuilder,
    EmbedBuilder,
    SlashCommandBuilder,
    StringSelectMenuBuilder
} from 'discord.js';

import type { Logger } from './pkg/@seedcord/logger';
import type {
    AnySelectMenuInteraction,
    AutocompleteInteraction,
    ButtonInteraction,
    ChatInputCommandInteraction,
    ContextMenuCommandInteraction,
    MenuActionItemInteraction,
    ModalSubmitInteraction
} from 'discord.js';

const BuilderTypes = {
    command: SlashCommandBuilder,
    context_menu: ContextMenuCommandBuilder,
    embed: EmbedBuilder,
    menu_string: StringSelectMenuBuilder,
    container: ContainerBuilder,
    button: ButtonBuilder
} as const;

type BuilderType = keyof typeof BuilderTypes;
type InstantiatedBuilder<Key extends BuilderType> = InstanceType<(typeof BuilderTypes)[Key]>;

export abstract class BuilderComponent<Key extends BuilderType> {
    protected readonly instance: InstantiatedBuilder<Key>;

    protected constructor(public readonly type: Key) {
        this.instance = new BuilderTypes[type]() as InstantiatedBuilder<Key>;
    }

    get component(): InstantiatedBuilder<Key> {
        return this.instance;
    }
}

const RowTypes = {
    actions: ActionRowBuilder,
    menu_string: ActionRowBuilder
} as const;

type RowType = keyof typeof RowTypes;
type InstantiatedActionRow<Key extends RowType> = InstanceType<(typeof RowTypes)[Key]>;

export abstract class RowComponent<Key extends RowType> {
    protected readonly instance: InstantiatedActionRow<Key>;

    protected constructor(public readonly type: Key) {
        this.instance = new RowTypes[type]() as InstantiatedActionRow<Key>;
    }

    get component(): InstantiatedActionRow<Key> {
        return this.instance;
    }
}

// event has the matching interaction because the rule reads this.event's djs type
type Repliable =
    | ChatInputCommandInteraction
    | ButtonInteraction
    | MenuActionItemInteraction
    | ModalSubmitInteraction
    | AnySelectMenuInteraction
    | ContextMenuCommandInteraction;

abstract class BaseHandler<Event> {
    protected readonly event!: Event;
    abstract execute(): Promise<void>;
}

abstract class RepliableHandler<Event> extends BaseHandler<Event> {}

export abstract class InteractionHandler<Event extends Repliable> extends RepliableHandler<Event> {}

export abstract class SlashHandler<Route extends string> extends InteractionHandler<ChatInputCommandInteraction> {
    declare protected readonly route: Route;
}

export abstract class UserContextMenuHandler<Names> extends InteractionHandler<ContextMenuCommandInteraction> {
    declare protected readonly names: Names;
}

export abstract class MessageContextMenuHandler<Names> extends InteractionHandler<ContextMenuCommandInteraction> {
    declare protected readonly names: Names;
}

export abstract class ComponentHandler<Event extends Repliable, Defs> extends InteractionHandler<Event> {
    declare protected readonly defs: Defs;
}

export abstract class ButtonHandler<Defs> extends ComponentHandler<ButtonInteraction, Defs> {}

export abstract class MenuActionItemHandler<Defs> extends ComponentHandler<MenuActionItemInteraction, Defs> {}

export abstract class ModalHandler<Defs> extends ComponentHandler<ModalSubmitInteraction, Defs> {}

export abstract class SelectMenuHandler<Defs> extends ComponentHandler<AnySelectMenuInteraction, Defs> {}

export abstract class StringMenuHandler<Defs> extends SelectMenuHandler<Defs> {}

export abstract class UserMenuHandler<Defs> extends SelectMenuHandler<Defs> {}

export abstract class RoleMenuHandler<Defs> extends SelectMenuHandler<Defs> {}

export abstract class ChannelMenuHandler<Defs> extends SelectMenuHandler<Defs> {}

export abstract class MentionableMenuHandler<Defs> extends SelectMenuHandler<Defs> {}

// AutocompleteHandler never passes the InteractionHandler gate. it extends BaseHandler directly.
export abstract class AutocompleteHandler<Route extends string> extends BaseHandler<AutocompleteInteraction> {
    declare protected readonly route: Route;
    protected respond(): Promise<void> {
        return this.event.respond([]);
    }
}

export abstract class InteractionMiddleware<Event extends Repliable = Repliable> extends RepliableHandler<Event> {}

export abstract class EventMiddleware<Event = unknown> extends BaseHandler<Event> {}

// the call site never imports Logger since plugins and framework classes reach a logger they inherit
export declare abstract class PluginBase {
    protected readonly logger: Logger;
}
