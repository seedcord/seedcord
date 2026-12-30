import { DiscordSnowflake } from '@sapphire/snowflake';
import { HttpStatus } from '@seedcord/utils/internal/http';
import {
    ApplicationCommandType,
    ApplicationIntegrationType,
    InteractionContextType,
    InteractionResponseType,
    InteractionType,
    Locale,
    MessageFlags,
    MessageType,
    RESTJSONErrorCodes
} from 'discord-api-types/v10';
import { z } from 'zod';

import { filledIn } from './components';
import { installOwners } from './installOwners';
import { interactionMemberPayload } from './payloads';
import { Refusal } from './Refusal';
import { interactionMessage, showModal } from './schemas/message';
import { validate } from './schemas/validate';
import { requestBody } from './spec/requestBody';
import { MAX_FILE_BYTES } from './Uploads';

import type { ApiRequest, UploadedFile } from './ApiRequest';
import type { ModalComponent } from './components';
import type { Messages, NewMessage } from './Messages';
import type { CommandBody } from './schemas/command';
import type { ChannelState, MessageState } from './state';
import type { World } from './World';
import type {
    APIApplicationCommandAutocompleteResponse,
    APIAuthorizingIntegrationOwnersMap,
    APIUser
} from 'discord-api-types/v10';
import type { Except } from 'type-fest';

const RESPONSE_WINDOW_MS = 3000;
const TOKEN_MINUTES = 15;
const TOKEN_LIFETIME_MS = TOKEN_MINUTES * 60 * 1000;
// https://docs.discord.com/developers/interactions/receiving-and-responding#create-followup-message
const MAX_USER_INSTALL_FOLLOW_UPS = 5;

/** A suggestion that the bot returned for an option with autocomplete. */
export interface Choice {
    readonly name: string;
    readonly value: string | number;
}

export interface Modal {
    readonly custom_id: string;
    readonly title: string;
    readonly components: readonly ModalComponent[];
}

type Answer =
    | { readonly kind: 'none' }
    // a deferred reply is a message with the Loading flag
    | { readonly kind: 'message'; readonly message: MessageState }
    | { readonly kind: 'modal'; readonly modal: Modal }
    | { readonly kind: 'choices'; readonly choices: readonly Choice[] };

// 'withdrawn' means that the bot deferred and then deleted the empty message
export type Outcome = Answer['kind'] | 'deferred' | 'withdrawn';

export interface Interaction {
    readonly id: string;
    readonly token: string;
    readonly type: InteractionType;
    readonly user: APIUser;
    readonly channel: ChannelState;
    readonly owners: APIAuthorizingIntegrationOwnersMap;
    // the message whose button or menu the user clicked
    readonly source: MessageState | undefined;
    readonly command: CommandBody | undefined;
    readonly customId: string | undefined;
    readonly followUps: MessageState[];
    answer: Answer;
    // TestReply sets this to find out when the bot sends the message after a defer or a modal
    onMessage?: () => void;
}

export interface NewInteraction
    extends
        Pick<Interaction, 'type' | 'user' | 'channel' | 'source'>,
        Partial<Pick<Interaction, 'command' | 'owners'>> {
    readonly data: object;
}

const callback = z.object({ type: z.enum(InteractionResponseType), data: z.unknown().optional() });
const autocompleteResult = requestBody<APIApplicationCommandAutocompleteResponse>(
    'ApplicationCommandAutocompleteCallbackRequest'
);
const deferData = z.strictObject({ flags: z.int().nullish() }).nullish();

const { ChannelMessageWithSource, DeferredChannelMessageWithSource, DeferredMessageUpdate, UpdateMessage } =
    InteractionResponseType;
const MESSAGE_ANSWERS = [ChannelMessageWithSource, DeferredChannelMessageWithSource];

export class Interactions {
    private readonly byToken = new Map<string, Interaction>();

    constructor(
        private readonly world: World,
        private readonly messages: Messages
    ) {}

    public create({ data, command, owners, ...rest }: NewInteraction): { interaction: Interaction; payload: object } {
        const { user, channel, source } = rest;
        const interaction: Interaction = {
            ...rest,
            command,
            customId: 'custom_id' in data ? String(data.custom_id) : undefined,
            // a button still runs from the account of whoever used the command, even when someone else clicks it
            owners:
                owners ??
                source?.data.interaction_metadata?.authorizing_integration_owners ??
                installOwners(this.world, user, channel, command?.integration_types),
            id: this.world.newId(),
            token: crypto.randomUUID().replaceAll('-', ''),
            followUps: [],
            answer: { kind: 'none' }
        };
        this.byToken.set(interaction.token, interaction);
        return { interaction, payload: this.payloadOf(interaction, data) };
    }

    public customIdOf(interactionId: string): string | undefined {
        return this.byToken.values().find(({ id }) => id === interactionId)?.customId;
    }

    public get awaitsAnswer(): boolean {
        return this.byToken.values().some((interaction) => interaction.answer.kind === 'none' && isInTime(interaction));
    }

    private payloadOf(interaction: Interaction, data: object): object {
        const { id, token, type, user, channel, source } = interaction;
        const guild = this.world.guildOf(channel);
        const member = guild && this.world.member(guild, user.id);
        return {
            id,
            application_id: this.world.applicationId,
            type,
            token,
            version: 1,
            data,
            channel: { ...this.world.show(channel), permissions: String(this.world.permissionsIn(channel, user.id)) },
            channel_id: channel.id,
            locale: this.world.locales.get(user.id) ?? Locale.EnglishUS,
            app_permissions: String(this.world.permissionsIn(channel, this.world.bot.id)),
            entitlements: this.world.entitlements.of(user.id, guild?.id),
            authorizing_integration_owners: interaction.owners,
            context: guild ? InteractionContextType.Guild : InteractionContextType.BotDM,
            attachment_size_limit: MAX_FILE_BYTES,
            ...(guild && member
                ? {
                      guild_id: guild.id,
                      guild: { id: guild.id, locale: guild.locale, features: [] },
                      guild_locale: guild.locale,
                      member: interactionMemberPayload(member, this.world.permissionsIn(channel, user.id))
                  }
                : { user }),
            ...(source && { message: this.messages.view(source) })
        };
    }

    public respond(request: ApiRequest): object | undefined {
        const interaction = this.byToken.get(request.param('token'));
        const { type, data } = request.parse(callback);
        if (interaction?.id !== request.param('interaction')) throw Refusal.unknown('interaction');
        if (interaction.answer.kind !== 'none') {
            throw new Refusal(
                HttpStatus.BadRequest,
                RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged,
                'Interaction has already been acknowledged.'
            );
        }
        if (!isInTime(interaction)) {
            const hint =
                'The bot answered too late. Discord only waits 3 seconds for the first answer. Call defer() before slow work.';
            throw Refusal.unknown('interaction', hint);
        }
        requireLegal(interaction, type);

        interaction.answer = this.answerWith(interaction, type, data, request.files);
        return request.queryParam('with_response') === 'true' ? this.callbackResult(interaction, type) : undefined;
    }

    private answerWith(
        interaction: Interaction,
        type: InteractionResponseType,
        data: unknown,
        files: readonly UploadedFile[]
    ): Answer {
        switch (type) {
            case InteractionResponseType.ChannelMessageWithSource: {
                return { kind: 'message', message: this.send(interaction, data, files) };
            }
            case InteractionResponseType.DeferredChannelMessageWithSource: {
                const visibleTo = this.audienceOf(interaction, validate(deferData, data)?.flags);
                return { kind: 'message', message: this.messages.postLoading(this.replyTo(interaction, visibleTo)) };
            }
            case InteractionResponseType.UpdateMessage:
            case InteractionResponseType.DeferredMessageUpdate: {
                const source = this.sourceOf(interaction);
                if (type === UpdateMessage) this.messages.edit(source, data, files);
                return { kind: 'message', message: source };
            }
            case InteractionResponseType.ApplicationCommandAutocompleteResult: {
                return { kind: 'choices', choices: validate(autocompleteResult, { type, data }).data.choices ?? [] };
            }
            default: {
                const { components, ...modal } = validate(showModal, data);
                return { kind: 'modal', modal: { ...modal, components: filledIn(components) } };
            }
        }
    }

    private sourceOf({ source }: Interaction): MessageState {
        if (!source || !this.world.messages.has(source.data.id)) throw Refusal.unknown('message');
        return source;
    }

    private send(interaction: Interaction, data: unknown, files: readonly UploadedFile[]): MessageState {
        const body = validate(interactionMessage, data ?? {});
        const visibleTo = this.audienceOf(interaction, body.flags);
        return this.messages.post({ ...this.replyTo(interaction, visibleTo), body, files });
    }

    private audienceOf(interaction: Interaction, flags: number | null | undefined): string | undefined {
        const { user, channel } = interaction;
        // Discord hides the replies of an app from someone's own account when they don't have this permission
        const isHidden =
            channel.guild_id !== undefined &&
            isOnlyOnAccount(interaction) &&
            this.world.missingIn(channel, user.id, ['UseExternalApps']).length > 0;
        return isHidden || ((flags ?? 0) & MessageFlags.Ephemeral) !== 0 ? user.id : undefined;
    }

    private replyTo(interaction: Interaction, visibleTo: string | undefined): Except<NewMessage, 'body' | 'files'> {
        return {
            // this lookup throws Discord's refusal if the bot already deleted the channel
            channel: this.world.channel(interaction.channel.id),
            author: this.world.bot,
            visibleTo,
            extra: {
                application_id: this.world.applicationId,
                webhook_id: this.world.applicationId,
                type: messageTypeOf(interaction),
                interaction_metadata: {
                    id: interaction.id,
                    type: interaction.type,
                    user: interaction.user,
                    authorizing_integration_owners: interaction.owners
                    // justified: only a modal submit's metadata has another required field, and discord.js doesn't read it
                } as NonNullable<MessageState['data']['interaction_metadata']>
            }
        };
    }

    // https://docs.discord.com/developers/interactions/receiving-and-responding#interaction-callback-response-object
    private callbackResult({ id, type: interactionType, answer }: Interaction, type: InteractionResponseType): object {
        const message = answer.kind === 'message' ? answer.message : undefined;
        const showsMessage = type === ChannelMessageWithSource || type === UpdateMessage;
        return {
            interaction: {
                id,
                type: interactionType,
                response_message_loading: type === DeferredChannelMessageWithSource,
                response_message_ephemeral: message?.visibleTo !== undefined,
                ...(message && { response_message_id: message.data.id })
            },
            resource: { type, ...(message && showsMessage && { message: this.messages.view(message) }) }
        };
    }

    // undefined when the token belongs to a real webhook
    public byWebhook(request: ApiRequest): Interaction | undefined {
        const interaction = this.byToken.get(request.param('token'));
        if (!interaction) return undefined;
        if (Date.now() - DiscordSnowflake.timestampFrom(interaction.id) > TOKEN_LIFETIME_MS) {
            throw Refusal.invalidWebhookToken();
        }
        // Discord makes the webhook when the bot first answers
        if (interaction.answer.kind === 'none') throw Refusal.unknown('webhook');
        return interaction;
    }

    public followUp(interaction: Interaction, request: ApiRequest): object {
        const { answer } = interaction;
        // Discord puts the first follow-up after a defer in the message that shows the bot thinking
        if (answer.kind === 'message' && outcomeOf(this.world, interaction) === 'deferred') {
            return this.fill(interaction, answer.message, request);
        }
        const { followUps } = interaction;
        if (isOnlyOnAccount(interaction) && followUps.length >= MAX_USER_INSTALL_FOLLOW_UPS) {
            throw new Refusal(
                HttpStatus.BadRequest,
                RESTJSONErrorCodes.ThisInteractionHasHitTheMaximumNumberOfFollowUpMessages,
                'This interaction has hit the maximum number of follow-up messages',
                {
                    hint: `Discord only takes ${String(MAX_USER_INSTALL_FOLLOW_UPS)} when someone runs the bot from their own account.`
                }
            );
        }
        const message = this.send(interaction, request.body, request.files);
        followUps.push(message);
        interaction.onMessage?.();
        return this.messages.view(message);
    }

    private fill(interaction: Interaction, message: MessageState, { body: data, files }: ApiRequest): object {
        const body = validate(interactionMessage, data ?? {});
        const reply = this.replyTo(interaction, message.visibleTo);
        const filled = this.messages.fillLoading(message, { ...reply, body, files });
        interaction.onMessage?.();
        return this.messages.view(filled);
    }

    public editMessage(interaction: Interaction, request: ApiRequest): object {
        const message = this.messageOf(interaction, request);
        if (isLoading(message)) return this.fill(interaction, message, request);
        return this.messages.view(this.messages.edit(message, request.body, request.files));
    }

    public messageOf({ answer, followUps }: Interaction, request: ApiRequest): MessageState {
        const id = request.param('message');
        const original = answer.kind === 'message' ? answer.message : undefined;
        const message =
            id === '@original' || id === original?.data.id ? original : followUps.find(({ data }) => data.id === id);
        if (!message || !this.world.messages.has(message.data.id)) throw Refusal.unknown('message');
        return message;
    }
}

function isOnlyOnAccount({ owners }: Interaction): boolean {
    return owners[ApplicationIntegrationType.GuildInstall] === undefined;
}

function isLoading({ data }: MessageState): boolean {
    return ((data.flags ?? 0) & MessageFlags.Loading) !== 0;
}

function isInTime({ id }: Interaction): boolean {
    return Date.now() - DiscordSnowflake.timestampFrom(id) <= RESPONSE_WINDOW_MS;
}

export function outcomeOf({ messages, channels }: World, { answer }: Interaction): Outcome {
    if (answer.kind !== 'message' || !isLoading(answer.message)) return answer.kind;
    const { id, channel_id: channelId } = answer.message.data;
    return messages.has(id) && channels.has(channelId) ? 'deferred' : 'withdrawn';
}

export function sentMessages({ answer, followUps }: Interaction): readonly MessageState[] {
    return answer.kind === 'message' && !isLoading(answer.message) ? [answer.message, ...followUps] : followUps;
}

function messageTypeOf({ type, command }: Interaction): MessageType {
    if (type !== InteractionType.ApplicationCommand) return MessageType.Default;
    return command?.type === ApplicationCommandType.ChatInput
        ? MessageType.ChatInputCommand
        : MessageType.ContextMenuCommand;
}

function requireLegal({ type, source }: Interaction, response: InteractionResponseType): void {
    const legal = legalAnswers(type, source !== undefined);
    if (legal.includes(response)) return;
    throw Refusal.invalidField('type', 'BASE_TYPE_CHOICES', `Value must be one of {${legal.join(', ')}}.`);
}

function legalAnswers(type: InteractionType, hasSource: boolean): InteractionResponseType[] {
    const updates = hasSource ? [DeferredMessageUpdate, UpdateMessage] : [];
    switch (type) {
        case InteractionType.ApplicationCommand: {
            return [...MESSAGE_ANSWERS, InteractionResponseType.Modal];
        }
        case InteractionType.MessageComponent: {
            return [...MESSAGE_ANSWERS, ...updates, InteractionResponseType.Modal];
        }
        case InteractionType.ModalSubmit: {
            return [...MESSAGE_ANSWERS, ...updates];
        }
        case InteractionType.ApplicationCommandAutocomplete: {
            return [InteractionResponseType.ApplicationCommandAutocompleteResult];
        }
        default: {
            return [InteractionResponseType.Pong];
        }
    }
}
