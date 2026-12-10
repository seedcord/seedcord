import type { EventGateContext, InteractionGateContext, WebhookEventGateContext } from '#bot/gates/Gate';
import type { ReplySender, SentMessage } from '#bot/ReplySender';
import type { GatewayOptionLens } from '#inputs/SlashOptions';
import type { Core } from '#interfaces/Core';
import type { GatewayFile } from '#interfaces/ReplyResponse';
import type { PageContext } from '#pagination/PageContext';
import type { Payloads } from './interaction/Payloads';
import type { GatewayWebhookEventName, ValidNonInteractionKeys } from './interactionTypes';
import type { WebhookEventPayloads } from '@seedcord/core';
import type { HandlerLens } from '@seedcord/core/handlers';
import type {
    APIInteractionGuildMember,
    ApplicationCommandOptionChoiceData,
    BooleanCache,
    CacheType,
    CacheTypeReducer,
    ChannelSelectMenuInteraction,
    ClientEvents,
    Collection,
    GuildMember,
    Message,
    ModalSubmitFields,
    RoleSelectMenuInteraction,
    User,
    UserSelectMenuInteraction
} from 'discord.js';

/** @internal The discord.js types the handler classes read on a gateway bot. */
export interface GatewayLens extends HandlerLens {
    readonly cache: CacheType;
    readonly core: Core;
    readonly message: SentMessage;
    readonly native: GatewayFile;
    readonly sender: ReplySender;
    readonly choice: ApplicationCommandOptionChoiceData;
    readonly user: User;
    readonly options: GatewayOptionLens<this['cache']>;
    readonly interactions: Payloads<this['cache']>;
    readonly events: Pick<ClientEvents, ValidNonInteractionKeys> & Pick<WebhookEventPayloads, GatewayWebhookEventName>;
    readonly interactionGate: InteractionGateContext;
    readonly eventGate: EventGateContext | WebhookEventGateContext;
    readonly pageContext: PageContext;
    readonly fields: ModalSubmitFields<this['cache']>;
    readonly selected: Selected<this['cache']>;
    readonly targets: Targets<this['cache']>;
}

interface Selected<Cache extends CacheType> {
    users: Collection<string, User>;
    members: UserSelectMenuInteraction<Cache>['members'];
    roles: RoleSelectMenuInteraction<Cache>['roles'];
    channels: ChannelSelectMenuInteraction<Cache>['channels'];
}

interface Targets<Cache extends CacheType> {
    user: User;
    member: CacheTypeReducer<Cache, GuildMember, APIInteractionGuildMember> | null;
    message: Message<BooleanCache<Cache>>;
}
