import { InteractionKind } from '@seedcord/core';
import {
    HandlerLoader,
    IgnoredCustomIds,
    InteractionRun,
    interactionMiddleware,
    isHandlerFor,
    matchRoute,
    MiddlewareRegistry,
    PublishDefault,
    RouteRegistry,
    unhandledSlots
} from '@seedcord/core/internal';
import { prefixOf } from '@seedcord/custom-id';
import { paint } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { asError } from '@seedcord/utils/internal';
import { Events } from 'discord.js';

import { CONFIRM_DEF } from '#bot/confirm/reserved';
import { autocompleteRunConfig, repliableRunConfig } from '#bot/controllers/gatewayRunConfig';
import { UnhandledAutocomplete, UnhandledRepliable } from '#bot/defaults';
import { slashRouteOf } from '#bUtilities/miscellaneous/slashRouteOf';

import type {
    HandlerConstructor,
    HandlerSlots,
    InteractionMiddlewareConstructor,
    ResolvedInteraction
} from '#handlers/constructors';
import type { Payloads } from '#handlers/interaction/Payloads';
import type { Core } from '#interfaces/Core';
import type { MiddlewareKind } from '@seedcord/core';
import type { ContextMenuLeaves, Initializeable, RouteMaps } from '@seedcord/core/internal';
import type { InFlight } from '@seedcord/core/node/internal';
import type { HmrAware, HmrUpdateEvent } from '@seedcord/types';
import type { Interaction } from 'discord.js';

const KIND_LABELS: Record<InteractionKind, string> = {
    [InteractionKind.Slash]: 'slash',
    [InteractionKind.Button]: 'buttons',
    [InteractionKind.Modal]: 'modals',
    [InteractionKind.StringMenu]: 'string selects',
    [InteractionKind.UserMenu]: 'user selects',
    [InteractionKind.RoleMenu]: 'role selects',
    [InteractionKind.ChannelMenu]: 'channel selects',
    [InteractionKind.MentionableMenu]: 'mentionable selects',
    [InteractionKind.MenuActionItem]: 'menu action items',
    [InteractionKind.MessageContextMenu]: 'message menus',
    [InteractionKind.UserContextMenu]: 'user menus',
    [InteractionKind.Autocomplete]: 'autocomplete'
};

export class InteractionDispatcher implements Initializeable, HmrAware {
    private readonly logger = new Logger('Interactions', { channel: 'interactions' });
    private isInitialized = false;

    private readonly routes = new RouteRegistry<HandlerSlots>();
    private readonly unhandled: HandlerSlots;

    private get maps(): RouteMaps<HandlerSlots> {
        return this.routes.maps;
    }

    private readonly ignored: IgnoredCustomIds;
    private readonly middlewares = new MiddlewareRegistry<InteractionMiddlewareConstructor>(interactionMiddleware);

    private readonly loader: HandlerLoader<HandlerConstructor, InteractionMiddlewareConstructor, MiddlewareKind>;

    constructor(
        protected core: Core,
        private readonly inFlight: InFlight
    ) {
        const { interactions = {} } = this.core.config.bot;
        // the global router would double-ack these clicks because the in-process getConfirmation() collector consumes them
        this.ignored = new IgnoredCustomIds([...(interactions.ignoreCustomIds ?? []), CONFIRM_DEF]);

        this.unhandled = unhandledSlots(interactions.unhandled ?? UnhandledRepliable, UnhandledAutocomplete);

        this.loader = new HandlerLoader({
            handlersDir: interactions.path,
            middlewaresDir: interactions.middlewares,
            middlewares: this.middlewares,
            host: this.core,
            logger: this.logger,
            isHandler: (value): value is HandlerConstructor => this.isHandlerClass(value),
            isMiddleware: (value): value is InteractionMiddlewareConstructor => this.isMiddlewareClass(value),
            storeHandler: (ctor, from) => this.routes.register(ctor, from),
            removeHandler: (ctor) => this.routes.unregister(ctor)
        });
    }

    public warnUnhandledRoutes(commandLeaves: Iterable<string>): void {
        this.routes.warnUnhandledRoutes(this.logger, commandLeaves);
    }

    public warnUnhandledContextMenuRoutes(leaves: ContextMenuLeaves): void {
        this.routes.warnUnhandledContextMenuRoutes(this.logger, leaves);
    }

    public async init(): Promise<void> {
        if (this.isInitialized) return;

        this.isInitialized = true;

        await this.loader.load();
        this.attachToClient();
        this.reportLoad();
    }

    private reportLoad(): void {
        const { utils } = this.logger;
        const { loadedHandlers, loadedMiddlewares } = this.loader;

        utils.summary(
            'Loaded',
            { 'interaction handlers': loadedHandlers.length, middlewares: loadedMiddlewares.length },
            'debug'
        );

        if (loadedMiddlewares.length > 0) {
            utils.block('Loaded middlewares', utils.entries(loadedMiddlewares), 'debug');
        }

        utils.block(
            'Loaded interaction handlers',
            [
                ...utils.entries(loadedHandlers),
                ...utils.counts(
                    Object.fromEntries(
                        Object.values(InteractionKind).map((kind) => [KIND_LABELS[kind], this.maps[kind].size])
                    )
                )
            ],
            'debug'
        );
    }

    private isHandlerClass(obj: unknown): obj is HandlerConstructor {
        return isHandlerFor(obj, 'gateway', 'interaction');
    }

    private isMiddlewareClass(obj: unknown): obj is InteractionMiddlewareConstructor {
        return isHandlerFor(obj, 'gateway', 'interactionMiddleware');
    }

    public async onHmr(event: HmrUpdateEvent): Promise<void> {
        await this.loader.onHmr(event);
    }

    private attachToClient(): void {
        this.core.bot.client.on(Events.InteractionCreate, (interaction) => {
            // a bot without an interactions folder or a contributed handler may answer with its own listener
            if (!this.loader.inUse) return;
            void this.inFlight.admit(() => {
                this.core.bus[PublishDefault]('anyInteraction', { interaction });
                return this.handleInteraction(interaction).catch((caught: unknown) => {
                    const error = asError(caught);
                    this.logger.error(`[${paint.coral.bold('UNHANDLED ERROR AT ROOT')}] ${error.name}`, error.stack);
                    this.core.bus[PublishDefault]('unhandledInteractionError', {
                        error,
                        interactionId: interaction.id
                    });
                });
            });
        });
    }

    private async handleInteraction(interaction: Interaction): Promise<void> {
        const resolved = this.resolvedOf(interaction);
        if (!resolved) {
            this.logger.warn(`Unhandled interaction type: ${interaction.type}`);
            return;
        }
        const { event } = resolved;
        if ('customId' in event && this.ignored.owns(event.customId)) return;
        await this.run(resolved);
    }

    // each branch narrows the interaction to the type its kind's handlers take
    private resolvedOf(interaction: Interaction): ResolvedInteraction | null {
        if (interaction.isChatInputCommand()) {
            return this.resolve(InteractionKind.Slash, slashRouteOf(interaction), interaction);
        }
        if (interaction.isAutocomplete()) {
            return this.resolve(InteractionKind.Autocomplete, slashRouteOf(interaction), interaction);
        }
        // the stable prefix (the routeKey minus its shape hash) routes an older-shape wire to its handler
        if (interaction.isModalSubmit()) {
            return this.resolve(InteractionKind.Modal, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isButton()) {
            return this.resolve(InteractionKind.Button, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isMenuActionItem()) {
            return this.resolve(InteractionKind.MenuActionItem, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isStringSelectMenu()) {
            return this.resolve(InteractionKind.StringMenu, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isUserSelectMenu()) {
            return this.resolve(InteractionKind.UserMenu, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isRoleSelectMenu()) {
            return this.resolve(InteractionKind.RoleMenu, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isChannelSelectMenu()) {
            return this.resolve(InteractionKind.ChannelMenu, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isMentionableSelectMenu()) {
            return this.resolve(InteractionKind.MentionableMenu, prefixOf(interaction.customId), interaction);
        }
        if (interaction.isMessageContextMenuCommand()) {
            return this.resolve(InteractionKind.MessageContextMenu, interaction.commandName, interaction);
        }
        if (interaction.isUserContextMenuCommand()) {
            return this.resolve(InteractionKind.UserContextMenu, interaction.commandName, interaction);
        }
        return null;
    }

    private resolve<Kind extends InteractionKind>(
        kind: Kind,
        key: string,
        event: Payloads[Kind]
    ): ResolvedInteraction<Kind> {
        return { ...matchRoute(this.maps, kind, key, this.unhandled), event };
    }

    private async run(resolved: ResolvedInteraction): Promise<void> {
        const { core, logger } = this;
        const config =
            resolved.kind === InteractionKind.Autocomplete
                ? autocompleteRunConfig({ resolved, core, logger })
                : repliableRunConfig({ resolved, core, logger, middlewares: this.middlewares.chainFor(resolved.kind) });
        await new InteractionRun(config).run();
    }
}
