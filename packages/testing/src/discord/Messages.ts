import { Snowflake } from '@sapphire/snowflake';
import { GatewayDispatchEvents, MessageFlags, MessageType } from 'discord-api-types/v10';
import { omit } from 'es-toolkit/object/omit';
import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';

import { emojisIn, filledIn } from './components';
import { isForward, refuseStickers, requireForwardSource, requireOnlyForward, requireSomething } from './contentRules';
import { UNKNOWN_EMOJI_HINT } from './emojis';
import { linkFiles, listedFiles, withLinkedFiles } from './media';
import { mentionsIn } from './mentions';
import { emptyMessage, newPoll, referenceTo, richEmbeds, snapshotOf, startsThread } from './messageParts';
import { channelPayload, memberWithoutUser } from './payloads';
import { isDm } from './permissions';
import { Refusal } from './Refusal';
import { isComponentsV2, messageBodies, OLD_FIELDS_HINT, withoutLegacyFields } from './schemas/message';
import { validate } from './schemas/validate';
import { Uploads } from './Uploads';

import type { UploadedFile } from './ApiRequest';
import type { MessageComponent } from './components';
import type { Reference } from './contentRules';
import type { ChannelState, MessageState } from './state';
import type { ThreadMembers } from './ThreadMembers';
import type { World } from './World';
import type {
    APIAttachment,
    APIMessage,
    APIMessageReference,
    APIUser,
    RESTPatchAPIChannelMessageJSONBody as MessageEdit,
    RESTPostAPIChannelMessageJSONBody as MessageBody
} from 'discord-api-types/v10';
import type { Except } from 'type-fest';

export interface NewMessage {
    readonly channel: ChannelState;
    readonly author: APIUser;
    readonly body: MessageBody;
    readonly files?: readonly UploadedFile[];
    readonly visibleTo?: string | undefined;
    readonly extra?: Partial<APIMessage>;
}

interface SystemMessage {
    readonly channel: ChannelState;
    readonly author: APIUser;
    readonly type: MessageType;
    readonly reference?: APIMessageReference;
    readonly mentions?: APIUser[];
    readonly content?: string;
}

const EDITABLE_FLAGS = MessageFlags.SuppressEmbeds | MessageFlags.IsComponentsV2;
const SHOWS_REFERENCE = new Set([MessageType.Reply, MessageType.ThreadStarterMessage]);
const TAKES_REPLIES = new Set([
    MessageType.Default,
    MessageType.Reply,
    MessageType.ChatInputCommand,
    MessageType.ContextMenuCommand
]);

export class Messages {
    public readonly uploads: Uploads;

    constructor(
        private readonly world: World,
        private readonly threadMembers: ThreadMembers,
        private readonly onComponents: (message: MessageState) => void
    ) {
        this.uploads = new Uploads(() => world.newId());
    }

    public post(sent: NewMessage): MessageState {
        const { channel, author, body, visibleTo } = sent;
        const { data, files } = this.compose(sent, this.blank(channel, author));
        const message = this.store(channel, { data, files, visibleTo });
        // an interaction's reply is a webhook message too
        if (data.webhook_id === undefined) this.threadMembers.add(channel, [author.id]);
        this.written(channel, message, body);
        return message;
    }

    // the message that Discord shows as "thinking" after a bot defers its reply
    public postLoading({ channel, author, visibleTo, extra }: Except<NewMessage, 'body' | 'files'>): MessageState {
        const flags = MessageFlags.Loading | ephemeralFlag(visibleTo);
        const data = { ...this.blank(channel, author), ...extra, flags };
        return this.store(channel, { data, files: [], visibleTo });
    }

    public fillLoading(message: MessageState, sent: NewMessage): MessageState {
        const { data, files } = this.compose(sent, message.data);
        message.files = files;
        Object.assign(message.data, data);
        this.changed(message);
        this.written(sent.channel, message, sent.body);
        return message;
    }

    private compose(
        { channel, author, body, files: sentFiles = [], visibleTo, extra }: NewMessage,
        base: APIMessage
    ): Pick<MessageState, 'data' | 'files'> {
        refuseStickers(body);
        const content = (body.content ?? '').trim();
        const files = this.uploads.addAll(channel, sentFiles, body.attachments);
        const components = this.linked(body.components, files);
        const embeds = richEmbeds(body.embeds).map((embed) => withLinkedFiles(embed, files));
        const { message_reference: reference, allowed_mentions: allowed } = body;
        const target = reference && this.targetOf(channel, reference);
        if (isForward(reference)) requireOnlyForward(body, sentFiles);
        // Discord ignores this flag on other messages and on the edit that fills a deferred reply
        const flags = ((body.flags ?? 0) & ~MessageFlags.Ephemeral) | ephemeralFlag(visibleTo);
        const data: APIMessage = {
            ...base,
            content,
            tts: body.tts ?? false,
            ...mentionsIn(this.world, {
                channel,
                author,
                message: { content, components },
                repliesTo: isForward(reference) ? undefined : target,
                webhookId: extra?.webhook_id,
                allowed
            }),
            attachments: isComponentsV2(flags) ? [] : listedFiles(embeds, files),
            embeds,
            type: MessageType.Default,
            flags,
            components,
            ...(reference && this.referenceFields(reference, target, flags)),
            ...(body.nonce !== undefined && { nonce: body.nonce }),
            ...(body.poll && { poll: newPoll(body.poll) }),
            ...extra
        };
        requireSomething(data);
        return { data, files };
    }

    private referenceFields(
        reference: Reference,
        target: MessageState | undefined,
        flags: number
    ): Partial<APIMessage> {
        const type = isForward(reference) ? MessageType.Default : MessageType.Reply;
        if (!target) return { type };
        return {
            type,
            message_reference: referenceTo(this.world.channel(target.data.channel_id), reference),
            ...(isForward(reference) && {
                flags: flags | MessageFlags.HasSnapshot,
                message_snapshots: [snapshotOf(target.data)]
            })
        };
    }

    // Discord posts these itself, like the one about a new pin
    public postSystem({ channel, author, type, reference, mentions = [], content = '' }: SystemMessage): void {
        const data: APIMessage = {
            ...this.blank(channel, author),
            type,
            mentions,
            content,
            ...(reference && { message_reference: reference })
        };
        this.store(channel, { data, files: [], visibleTo: undefined });
    }

    private linked(
        sent: readonly MessageComponent[] | null | undefined,
        files: readonly APIAttachment[]
    ): MessageComponent[] {
        const components = filledIn(sent ?? []);
        this.requireKnownEmojis(components);
        linkFiles(components, files, () => this.world.newId());
        return components;
    }

    private written(channel: ChannelState, message: MessageState, { components }: MessageBody | MessageEdit): void {
        if (components) this.onComponents(message);
        this.addMentioned(channel, message);
    }

    // Discord also adds people to a thread when a message there pings them or one of their roles
    private addMentioned(channel: ChannelState, { data, visibleTo }: MessageState): void {
        const guild = this.world.guildOf(channel);
        if (visibleTo !== undefined || !guild) return;
        const pinged = new Set([...data.mentions.map(({ id }) => id), ...data.mention_roles]);
        const members = guild.members
            .values()
            .filter(({ user, roles }) => [user.id, ...roles].some((id) => pinged.has(id)));
        this.threadMembers.add(channel, members.map(({ user }) => user.id).toArray());
    }

    private blank(channel: ChannelState, author: APIUser): APIMessage {
        return emptyMessage(this.world.newId(), channel.id, author);
    }

    private store(channel: ChannelState, created: Except<MessageState, 'reactions' | 'edits'>): MessageState {
        const message: MessageState = { ...created, reactions: new Map(), edits: 0 };
        const { id } = message.data;
        this.world.messages.set(id, message);
        if (message.visibleTo !== undefined) return message;
        const { thread } = channel;
        if (thread) {
            message.data.position = thread.messageCount;
            if (thread.metadata.archived) {
                Object.assign(thread.metadata, { archived: false, archive_timestamp: new Date().toISOString() });
                this.world.emit(GatewayDispatchEvents.ThreadUpdate, this.world.show(channel));
                this.threadMembers.announceBot(channel);
            }
            if (!startsThread(message.data)) {
                thread.messageCount += 1;
                thread.totalSent += 1;
            }
        }
        // a test can add an old message after a newer one
        if (Snowflake.compare(id, channel.last_message_id ?? '0') > 0) channel.last_message_id = id;
        this.world.emit(GatewayDispatchEvents.MessageCreate, this.eventPayload(message));
        return message;
    }

    public edit(message: MessageState, body: unknown, sentFiles: readonly UploadedFile[] = []): MessageState {
        // Discord checks an edit against the flags that the message already has
        const kept = (message.data.flags ?? 0) & MessageFlags.IsComponentsV2;
        const sent: { flags?: unknown } = isPlainObject(body) ? body : {};
        const { flags = null } = sent;
        const withKept = flags === null || typeof flags === 'number' ? (flags ?? 0) | kept : flags;
        const edited = validate(messageBodies(message.data.author).edit, { ...sent, flags: withKept });
        return this.change(message, flags === null ? omit(edited, ['flags']) : edited, sentFiles);
    }

    private change(message: MessageState, edited: MessageEdit, sentFiles: readonly UploadedFile[]): MessageState {
        const { data } = message;
        // edits a copy because the checks below can still refuse the edit
        const next = structuredClone(data);
        const files = this.editedFiles(message, edited, sentFiles);
        if (edited.embeds !== undefined) {
            next.embeds = richEmbeds(edited.embeds).map((embed) => withLinkedFiles(embed, files));
        }
        if (edited.content !== undefined) next.content = (edited.content ?? '').trim();
        if (edited.components !== undefined) next.components = this.linked(edited.components, files);
        if (edited.content !== undefined || edited.components !== undefined) {
            const mentions = mentionsIn(this.world, {
                channel: this.world.channel(data.channel_id),
                author: data.author,
                message: next,
                repliesTo: this.referencedBy(data),
                webhookId: data.webhook_id,
                allowed: edited.allowed_mentions
            });
            Object.assign(next, mentions);
        }
        if (typeof edited.flags === 'number') {
            next.flags = ((data.flags ?? 0) & ~EDITABLE_FLAGS) | edited.flags;
        }
        // Discord keeps the old content and embeds when an edit turns on components v2
        if (isComponentsV2(next.flags)) validate(withoutLegacyFields, next, OLD_FIELDS_HINT);
        next.attachments = isComponentsV2(next.flags) ? [] : listedFiles(next.embeds, files);
        requireSomething(next);

        message.files = files;
        message.edits += 1;
        // Discord doesn't show a message as edited when only its flags change
        const isShown = Object.keys(edited).some((field) => field !== 'flags');
        Object.assign(data, next, isShown && { edited_timestamp: new Date().toISOString() });
        this.changed(message);
        this.written(this.world.channel(data.channel_id), message, edited);
        return message;
    }

    private editedFiles(
        { data, files }: MessageState,
        { attachments: listed }: MessageEdit,
        sentFiles: readonly UploadedFile[]
    ): APIAttachment[] {
        const keep = new Set((listed ?? files).map(({ id }) => String(id)));
        const uploaded = this.uploads.addAll(this.world.channel(data.channel_id), sentFiles, listed);
        return [...files.filter(({ id }) => keep.has(id)), ...uploaded];
    }

    public changed(message: MessageState): void {
        if (message.visibleTo !== undefined) return;
        this.world.emit(GatewayDispatchEvents.MessageUpdate, this.eventPayload(message));
    }

    public remove({ data, visibleTo }: MessageState): void {
        this.world.messages.delete(data.id);
        if (visibleTo !== undefined) return;
        const { guild_id: guildId, thread } = this.world.channel(data.channel_id);
        if (thread && !startsThread(data)) thread.messageCount -= 1;
        this.world.emit(GatewayDispatchEvents.MessageDelete, {
            id: data.id,
            channel_id: data.channel_id,
            ...(guildId !== undefined && { guild_id: guildId })
        });
    }

    public removeMany({ id, guild_id: guildId, thread }: ChannelState, removed: readonly MessageState[]): void {
        if (removed.length === 0) return;
        for (const { data } of removed) this.world.messages.delete(data.id);
        if (thread) thread.messageCount -= removed.filter(({ data }) => !startsThread(data)).length;
        this.world.emit(GatewayDispatchEvents.MessageDeleteBulk, {
            ids: removed.map(({ data }) => data.id),
            channel_id: id,
            guild_id: guildId
        });
    }

    // the content is empty when the bot asks for it without the MessageContent intent
    public view({ data }: MessageState): APIMessage {
        return this.withReference(data, (message) => this.readable(message));
    }

    // a test can always read the content because the intent only limits the bot
    public fullView({ data }: MessageState): APIMessage {
        return this.withReference(data, (message) => this.withThread(message));
    }

    private withReference(data: APIMessage, show: (message: APIMessage) => APIMessage): APIMessage {
        const shown = show(data);
        if (!data.message_reference || !SHOWS_REFERENCE.has(data.type)) return shown;
        const target = this.referencedBy(data);
        return { ...shown, referenced_message: target ? show(target.data) : null };
    }

    // a bot can read the target of a message command without the content intent
    public menuTarget(message: MessageState): APIMessage {
        return { ...this.view(message), ...this.withThread(message.data) };
    }

    private readable(data: APIMessage): APIMessage {
        const { caller, intents } = this.world;
        const message = this.withThread(data);
        return isDm(this.world.channel(data.channel_id)) || !caller.isBot ? message : intents.readable(message);
    }

    private referencedBy({ message_reference: reference }: APIMessage): MessageState | undefined {
        return this.world.messages.get(reference?.message_id ?? '');
    }

    private withThread(data: APIMessage): APIMessage {
        const copy = structuredClone(data);
        // a thread has the same id as the message that starts it
        const thread = this.world.channels.get(data.id);
        if (!thread || startsThread(data)) return copy;
        return {
            ...copy,
            flags: (copy.flags ?? 0) | MessageFlags.HasThread,
            // justified: a channel with a message's id is always a thread
            thread: channelPayload(thread) as NonNullable<APIMessage['thread']>
        };
    }

    private eventPayload(message: MessageState): object {
        const { data } = message;
        const channel = this.world.channel(data.channel_id);
        const guild = this.world.guildOf(channel);
        // the bot gets this event, even after a person's request
        const seen = this.world.caller.run(this.world.bot, () => this.view(message));
        // a message event doesn't include the thread
        const shown = omit(seen, ['thread']);
        return {
            ...shown,
            // only the event has these members. the same message from the API doesn't
            mentions: shown.mentions.map((user) => ({ ...user, ...memberWithoutUser(guild, user.id) })),
            channel_type: channel.type,
            ...(guild && { guild_id: guild.id }),
            ...(data.webhook_id === undefined && memberWithoutUser(guild, data.author.id))
        };
    }

    private requireKnownEmojis(components: readonly MessageComponent[]): void {
        const unknown = emojisIn(components).find(({ id }) => !this.world.emojis.has(id));
        if (!unknown) return;
        const path = [...unknown.path, 'id'].join('.');
        throw Refusal.invalidField(path, 'COMPONENT_INVALID_EMOJI', 'Invalid emoji', UNKNOWN_EMOJI_HINT);
    }

    private targetOf(channel: ChannelState, reference: Reference): MessageState | undefined {
        const { message_id: id, channel_id: channelId, fail_if_not_exists: mustExist } = reference;
        requireForwardSource(reference);
        const found = this.world.messages.get(id);
        const isFound = found?.data.channel_id === (channelId ?? channel.id) && found.visibleTo === undefined;
        const target = isFound ? found : undefined;
        if (target && !isForward(reference) && !TAKES_REPLIES.has(target.data.type)) {
            const code = 'REPLIES_CANNOT_REPLY_TO_SYSTEM_MESSAGE';
            throw Refusal.invalidField('message_reference', code, 'Cannot reply to a system message');
        }
        if (target || mustExist === false) return target;
        throw Refusal.invalidField('message_reference', 'MESSAGE_REFERENCE_UNKNOWN_MESSAGE', 'Unknown message');
    }
}

function ephemeralFlag(visibleTo: string | undefined): number {
    return visibleTo === undefined ? 0 : MessageFlags.Ephemeral;
}
