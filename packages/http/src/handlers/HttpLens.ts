import type { ModalFields } from '#inputs/ModalFields';
import type { HttpOptionLens } from '#inputs/SlashOptions';
import type { Core } from '#interfaces/Core';
import type { ReplySender, SentMessage } from '#reply/ReplySender';
import type { InteractionGateContext } from '#src/gates/Gate';
import type { PageContext } from '#src/pagination/PageContext';
import type { Payloads } from './interaction/Payloads';
import type { Collection } from '@discordjs/collection';
import type { HandlerLens } from '@seedcord/core/handlers';
import type {
    APIApplicationCommandOptionChoice,
    APIInteractionDataResolvedChannel,
    APIInteractionDataResolvedGuildMember,
    APIMessage,
    APIRole,
    APIUser
} from 'discord-api-types/v10';

/** @internal The raw API types the handler classes read on an http bot. */
export interface HttpLens extends HandlerLens {
    readonly cache: unknown;
    readonly core: Core;
    readonly message: SentMessage;
    readonly native: never;
    readonly sender: ReplySender;
    readonly choice: APIApplicationCommandOptionChoice;
    readonly user: APIUser;
    readonly options: HttpOptionLens;
    readonly interactions: Payloads;
    // empty until seedcord maps Discord's webhook events for an http bot
    readonly events: Record<never, never>;
    readonly interactionGate: InteractionGateContext;
    readonly eventGate: never;
    readonly pageContext: PageContext;
    readonly fields: ModalFields;
    readonly selected: {
        users: Collection<string, APIUser>;
        members: Collection<string, APIInteractionDataResolvedGuildMember>;
        roles: Collection<string, APIRole>;
        channels: Collection<string, APIInteractionDataResolvedChannel>;
    };
    readonly targets: {
        user: APIUser;
        member: APIInteractionDataResolvedGuildMember | null;
        message: APIMessage;
    };
}
