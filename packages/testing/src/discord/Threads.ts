import { HttpStatus } from '@seedcord/utils/internal/http';
import {
    ChannelType,
    GatewayDispatchEvents,
    MessageReferenceType,
    MessageType,
    RESTJSONErrorCodes,
    ThreadAutoArchiveDuration
} from 'discord-api-types/v10';
import { omitBy } from 'es-toolkit/object/omitBy';

import { channelName } from './channelName';
import { knownTags, requireRoomForPin, requireTag } from './channelRules';
import { Refusal } from './Refusal';
import { requireThreadChange, requireThreadType } from './threadRules';

import type { Messages, NewMessage } from './Messages';
import type { ChannelState, MessageState, ThreadState } from './state';
import type { ThreadMembers } from './ThreadMembers';
import type { World } from './World';
import type { RESTPatchAPIChannelJSONBody, RESTPostAPIChannelThreadsJSONBody } from 'discord-api-types/v10';
import type { Except } from 'type-fest';

type ThreadFields = Pick<
    RESTPostAPIChannelThreadsJSONBody,
    'name' | 'auto_archive_duration' | 'rate_limit_per_user' | 'invitable'
> & { readonly applied_tags?: readonly string[] | null | undefined };

interface NewThread {
    readonly parent: ChannelState;
    readonly type: ChannelType;
    readonly body: ThreadFields;
    readonly id?: string;
    // the bot by default
    readonly ownerId?: string | undefined;
}

interface NewPost extends Pick<NewThread, 'parent' | 'body' | 'ownerId'> {
    readonly message: Except<NewMessage, 'channel'>;
}

export class Threads {
    constructor(
        private readonly world: World,
        private readonly messages: Messages,
        private readonly threadMembers: ThreadMembers
    ) {}

    public start(options: NewThread): ChannelState {
        const thread = this.add(options);
        this.announce(thread);
        return thread;
    }

    private announce(thread: ChannelState): void {
        this.world.emit(GatewayDispatchEvents.ThreadCreate, { ...this.world.show(thread), newly_created: true });
    }

    private add(options: NewThread): ChannelState {
        const { parent, type, body, id = this.world.newId(), ownerId = this.world.caller.user.id } = options;
        const guild = this.world.requireGuildOf(parent);
        requireThreadType(parent, type);
        const now = new Date().toISOString();
        return this.world.addChannel(guild, body.name, type, {
            id,
            parent_id: parent.id,
            rate_limit_per_user: body.rate_limit_per_user ?? parent.settings.default_thread_rate_limit_per_user ?? 0,
            thread: {
                owner_id: ownerId,
                members: new Map([[ownerId, now]]),
                messageCount: 0,
                totalSent: 0,
                appliedTags: knownTags(parent, body.applied_tags),
                metadata: {
                    archived: false,
                    locked: false,
                    auto_archive_duration: body.auto_archive_duration ?? ThreadAutoArchiveDuration.ThreeDays,
                    archive_timestamp: now,
                    create_timestamp: now,
                    ...(type === ChannelType.PrivateThread && { invitable: body.invitable ?? true })
                }
            }
        });
    }

    public startFrom(message: MessageState, body: ThreadFields): ChannelState {
        const { data } = message;
        if (this.world.channels.has(data.id)) {
            throw new Refusal(
                HttpStatus.BadRequest,
                RESTJSONErrorCodes.ThreadAlreadyCreatedForMessage,
                'A thread has already been created for this message'
            );
        }
        const parent = this.world.channel(data.channel_id);
        const isAnnouncement = parent.type === ChannelType.GuildAnnouncement;
        const type = isAnnouncement ? ChannelType.AnnouncementThread : ChannelType.PublicThread;
        const thread = this.add({ parent, body, id: data.id, type });
        // Discord sends MESSAGE_UPDATE because the message now has the HasThread flag
        this.messages.changed(message);
        this.announce(thread);
        this.messages.postSystem({
            channel: thread,
            author: this.world.caller.user,
            type: MessageType.ThreadStarterMessage,
            reference: {
                type: MessageReferenceType.Default,
                channel_id: parent.id,
                message_id: data.id,
                ...(parent.guild_id !== undefined && { guild_id: parent.guild_id })
            }
        });
        return thread;
    }

    public change(channel: ChannelState, thread: ThreadState, body: RESTPatchAPIChannelJSONBody): void {
        requireThreadChange(this.world, channel, body);
        requireRoomForPin(this.world, channel, body.flags);
        const { archived, locked, invitable, auto_archive_duration: archiveAfter, applied_tags: tags } = body;
        const changes = { archived, locked, invitable, auto_archive_duration: archiveAfter };
        const reopens = thread.metadata.archived && archived === false;
        Object.assign(
            thread.metadata,
            omitBy(changes, (value) => value === undefined),
            archived !== undefined && { archive_timestamp: new Date().toISOString() }
        );
        if (typeof body.flags === 'number') channel.flags = body.flags;
        if (typeof body.rate_limit_per_user === 'number') channel.rate_limit_per_user = body.rate_limit_per_user;
        if (tags) thread.appliedTags = knownTags(this.world.channel(channel.parent_id ?? ''), tags);
        if (body.name) this.rename(channel, channelName(channel.type, body.name));
        this.world.emit(GatewayDispatchEvents.ThreadUpdate, this.world.show(channel));
        if (reopens) this.threadMembers.announceBot(channel);
    }

    private rename(channel: ChannelState, name: string): void {
        if (channel.name === name) return;
        channel.name = name;
        this.messages.postSystem({
            channel,
            author: this.world.caller.user,
            type: MessageType.ChannelNameChange,
            content: name
        });
    }

    public startPost({ message, ...post }: NewPost): MessageState {
        requireTag(post.parent, knownTags(post.parent, post.body.applied_tags));
        const thread = this.start({ ...post, type: ChannelType.PublicThread });
        post.parent.last_message_id = thread.id;
        // a post has the same id as its first message
        return this.messages.post({ ...message, channel: thread, extra: { ...message.extra, id: thread.id } });
    }
}
