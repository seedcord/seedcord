import { DiscordSnowflake, Snowflake } from '@sapphire/snowflake';
import { paint } from '@seedcord/errors';
import { HttpStatus } from '@seedcord/utils/internal/http';
import {
    ChannelType,
    GatewayDispatchEvents,
    Locale,
    PermissionFlagsBits,
    RESTJSONErrorCodes
} from 'discord-api-types/v10';

import { setupProblem } from '#src/setupProblem';

import { Caller } from './Caller';
import { channelName } from './channelName';
import { EmojiStore } from './EmojiStore';
import { Entitlements } from './Entitlements';
import { EventFeed } from './EventFeed';
import { GatewayChannels } from './GatewayChannels';
import { Intents } from './Intents';
import { newChannel } from './newChannel';
import { newUser } from './newUser';
import { channelPayload, emojiPayload, joinedThread, memberPayload, rolePayload, voiceStatePayload } from './payloads';
import {
    bitsOf,
    channelPermissions,
    DM_PERMISSIONS,
    EVERYONE_PERMISSIONS,
    hasAll,
    isThread,
    NO_PERMISSIONS
} from './permissions';
import { Refusal, UNKNOWN_USER_HINT } from './Refusal';
import { newRole, positionBelow } from './roles';

import type { ApplicationSettings } from './application';
import type { NewEmoji, StoredEmoji } from './EmojiStore';
import type { EventListener } from './EventFeed';
import type { ChannelEvent } from './GatewayChannels';
import type { ChannelFields } from './newChannel';
import type { PermissionName } from './permissions';
import type { RoleFields } from './roles';
import type {
    ChannelState,
    CommandState,
    GuildState,
    InviteState,
    LocaleCode,
    MemberState,
    MessageState,
    WebhookState
} from './state';
import type { APIRole, APIUser } from 'discord-api-types/v10';
import type { ExcludeStrict } from 'type-fest';

interface NewUser {
    readonly bot?: boolean | undefined;
    readonly id?: string | undefined;
    readonly createdAt?: Date | undefined;
}

const ACCOUNT_AGE = 365 * 24 * 60 * 60 * 1000; // some bots kick new accounts
const MEMBERSHIP_AGE = 30 * 24 * 60 * 60 * 1000;

export class World {
    public readonly users = new Map<string, APIUser>();
    public readonly guilds = new Map<string, GuildState>();
    public readonly channels = new Map<string, ChannelState>();
    public readonly messages = new Map<string, MessageState>();
    public readonly webhooks = new Map<string, WebhookState>();
    public readonly emojis = new EmojiStore();
    public readonly invites = new Map<string, InviteState>();
    public readonly entitlements = new Entitlements();
    // ids of users who installed the bot on their own account
    public readonly installs = new Set<string>();
    // ids of users who don't take direct messages from their servers
    public readonly closedDms = new Set<string>();
    // the languages that users picked, by user id. English for everyone else
    public readonly locales = new Map<string, LocaleCode>();
    public readonly bot: APIUser;
    public readonly appOwner: APIUser;
    public readonly caller = new Caller(this);
    private readonly feed = new EventFeed(() => this.gatewayChannels.reveal());
    public readonly gatewayChannels = new GatewayChannels(this, this.feed);
    public readonly intents: Intents;
    public commands: CommandState[] = [];
    public applicationSettings: ApplicationSettings = {};

    constructor(public readonly applicationId: string) {
        this.bot = newUser(applicationId, 'your-bot', true);
        this.users.set(this.bot.id, this.bot);
        this.intents = new Intents(this.bot.id);
        this.appOwner = this.addUser('app-owner');
    }

    // discord.js and seedcord read the creation time out of an id
    public newId(timestamp = Date.now()): string {
        if (timestamp >= DiscordSnowflake.epoch) return String(DiscordSnowflake.generate({ timestamp }));
        const date = paint.iris(new Date(timestamp).toISOString());
        throw setupProblem(
            `Discord's ids start in 2015, and this one would be from ${date}. Set the test's clock or ${paint.bold('createdAt')} to a later date. A new member's account is a year old by default.`
        );
    }

    // only a message passes `others` because a thread can have the same id as its message
    public chosenId(id: string, ...others: readonly Pick<Set<string>, 'has'>[]): string {
        const roles = this.guilds.values().map((guild) => guild.roles);
        const states = [this.users, this.guilds, this.channels, this.emojis, ...roles, ...others];
        const isTaken = states.some((state) => state.has(id));
        if (/^\d+$/.test(id) && !isTaken) return id;
        throw setupProblem(
            isTaken
                ? `Something else in this test already has the id ${paint.sky(id)}.`
                : `"${paint.sky(id)}" isn't a Discord id. If it comes from an environment variable, set that one in .env.test.`
        );
    }

    public onEvent(listener: EventListener): () => void {
        return this.feed.listen(listener);
    }

    // send a channel event with gatewayChannels.emit() because the bot might not be allowed to see the channel
    public emit(event: ExcludeStrict<GatewayDispatchEvents, ChannelEvent>, data: object): void {
        this.feed.emit(event, data);
    }

    public withoutEvents<Result>(change: () => Result): Result {
        return this.feed.silence(change);
    }

    public addUser(username: string, { bot = false, id, createdAt }: NewUser = {}): APIUser {
        if (id !== undefined && createdAt) {
            throw setupProblem(
                `${username} can't have both an id and createdAt. Discord reads the date out of the id.`
            );
        }
        const chosen = this.chosenId(id ?? this.newId(createdAt?.getTime() ?? Date.now() - ACCOUNT_AGE));
        const user = newUser(chosen, username, bot);
        this.users.set(user.id, user);
        return user;
    }

    public addGuild(name: string, chosen = this.newId(Date.now() - ACCOUNT_AGE)): GuildState {
        const id = this.chosenId(chosen);
        const owner = this.addUser(`${name.toLowerCase().replaceAll(' ', '-')}-owner`);
        const guild: GuildState = {
            id,
            name,
            locale: Locale.EnglishUS,
            settings: {},
            ownerId: owner.id,
            roles: new Map(),
            members: new Map(),
            bans: new Map(),
            personalRoles: new Map(),
            voice: new Map(),
            systemChannelId: null
        };
        this.guilds.set(id, guild);
        guild.roles.set(id, newRole({ id, name: '@everyone', permissions: bitsOf(EVERYONE_PERMISSIONS), position: 0 }));
        this.addMember(guild, owner);

        const botRole = this.addRole(guild, {
            name: this.bot.username,
            position: positionBelow(guild),
            permissions: NO_PERMISSIONS,
            managed: true,
            tags: { bot_id: this.bot.id }
        });
        this.addMember(guild, this.bot).roles.push(botRole.id);
        guild.personalRoles.set(this.bot.id, botRole.id);
        guild.systemChannelId = this.addChannel(guild, 'general', ChannelType.GuildText).id;
        return guild;
    }

    public addMember(guild: GuildState, user: APIUser, joinedAt?: Date): MemberState {
        if (guild.bans.has(user.id)) throw setupProblem(`${user.username} is banned from ${guild.name}.`);
        // nobody can join before their account exists
        const earliest = Math.max(Date.now() - MEMBERSHIP_AGE, DiscordSnowflake.timestampFrom(user.id));
        const member: MemberState = {
            user,
            nick: null,
            roles: [],
            joined_at: (joinedAt ?? new Date(earliest)).toISOString(),
            communication_disabled_until: null,
            mute: false,
            deaf: false
        };
        guild.members.set(user.id, member);
        return member;
    }

    public removeMember(guild: GuildState, member: MemberState): void {
        const { user } = member;
        if (user.id === guild.ownerId) {
            const hint = 'The owner of a server is always in it.';
            throw new Refusal(HttpStatus.BadRequest, RESTJSONErrorCodes.InvalidGuild, 'Invalid Guild', { hint });
        }
        if (guild.voice.has(user.id)) this.moveVoice(guild, member, null);
        guild.members.delete(user.id);
        for (const { thread } of this.channelsOf(guild)) thread?.members.delete(user.id);
        this.emit(GatewayDispatchEvents.GuildMemberRemove, { guild_id: guild.id, user });
        if (user.id === this.bot.id) this.emit(GatewayDispatchEvents.GuildDelete, { id: guild.id });
    }

    public moveVoice(guild: GuildState, member: MemberState, channelId: string | null): void {
        if (channelId === null) guild.voice.delete(member.user.id);
        else guild.voice.set(member.user.id, channelId);
        this.emitVoiceState(guild, member);
    }

    public emitVoiceState(guild: GuildState, member: MemberState): void {
        this.emit(GatewayDispatchEvents.VoiceStateUpdate, { ...voiceStatePayload(guild, member), guild_id: guild.id });
    }

    public addRole(guild: GuildState, { id = this.newId(), ...role }: RoleFields): APIRole {
        // every new role starts at position 1 on Discord, even when another role is already there
        const added = newRole({ id: this.chosenId(id), name: 'new role', position: 1, ...role });
        guild.roles.set(added.id, added);
        this.emit(GatewayDispatchEvents.GuildRoleCreate, { guild_id: guild.id, role: rolePayload(added) });
        return added;
    }

    public addChannel(
        guild: GuildState,
        name: string,
        type: ChannelType,
        { id = this.newId(), ...rest }: Partial<ChannelState> = {}
    ): ChannelState {
        const parent = this.channels.get(rest.parent_id ?? '');
        return this.storeChannel({
            id: this.chosenId(id),
            type,
            guild_id: guild.id,
            name: channelName(type, name),
            position: this.channelsOf(guild).length,
            // a new channel starts with the permissions of its category
            permission_overwrites: structuredClone(parent?.permission_overwrites ?? []),
            ...rest
        });
    }

    public addEmoji(owner: string, { id = this.newId(), ...fields }: NewEmoji): StoredEmoji {
        const guild = this.guilds.get(owner);
        const user = guild ? this.user(guild.ownerId) : this.bot;
        const added = this.emojis.add(owner, { user, ...fields, id: this.chosenId(id) });
        this.emitEmojis(owner);
        return added;
    }

    public emitEmojis(owner: string): void {
        // Discord doesn't send an event for the application's own emojis
        if (!this.guilds.has(owner)) return;
        const emojis = this.emojis.of(owner).map(emojiPayload);
        this.emit(GatewayDispatchEvents.GuildEmojisUpdate, { guild_id: owner, emojis });
    }

    public dmWith(user: APIUser): ChannelState {
        const existing = this.channels.values().find(({ recipient }) => recipient?.id === user.id);
        return (
            existing ??
            this.storeChannel({ type: ChannelType.DM, guild_id: undefined, name: user.username, recipient: user })
        );
    }

    public botGuilds(): GuildState[] {
        return this.guilds
            .values()
            .filter(({ members }) => members.has(this.bot.id))
            .toArray();
    }

    public sharesServer(userId: string): boolean {
        return this.botGuilds().some(({ members }) => members.has(userId));
    }

    // false when people can only use the bot in this channel from their own account
    public isServerInstall(channel: ChannelState, userId: string): boolean {
        const guild = this.guildOf(channel);
        return guild ? guild.members.has(this.bot.id) : this.sharesServer(userId);
    }

    private storeChannel(fields: ChannelFields): ChannelState {
        const channel = newChannel({ id: this.newId(), ...fields });
        this.channels.set(channel.id, channel);
        return channel;
    }

    // the channel as Discord shows it to the bot
    public show(channel: ChannelState): object {
        return { ...channelPayload(channel), ...joinedThread(channel, this.bot.id) };
    }

    public channelsOf(guild: GuildState): ChannelState[] {
        return this.channels
            .values()
            .filter(({ guild_id: id }) => id === guild.id)
            .toArray();
    }

    // ephemeral messages never show up in a channel's history
    public messagesIn(channel: ChannelState): MessageState[] {
        return this.messages
            .values()
            .filter(({ data, visibleTo }) => data.channel_id === channel.id && visibleTo === undefined)
            .toArray()
            .toSorted((left, right) => Snowflake.compare(left.data.id, right.data.id));
    }

    public guild(id: string): GuildState {
        const guild = this.guilds.get(id);
        if (guild) return guild;
        const fix = paint.bold(`discord.guild('Its name', { id: '${id}' })`);
        const hint = `No server in this test has the id ${paint.sky(id)}. If your bot has that id in its code, add the server with ${fix}.`;
        throw Refusal.unknown('guild', hint);
    }

    public guildOf(channel: ChannelState): GuildState | undefined {
        return channel.guild_id === undefined ? undefined : this.guild(channel.guild_id);
    }

    public requireGuildOf(channel: ChannelState): GuildState {
        const guild = this.guildOf(channel);
        if (!guild) throw Refusal.notInDm();
        return guild;
    }

    public user(id: string): APIUser {
        const user = this.users.get(id === '@me' ? this.caller.user.id : id);
        if (!user) throw Refusal.unknown('user', UNKNOWN_USER_HINT);
        return user;
    }

    // calls user() because Discord has another error for a user who doesn't exist
    public member(guild: GuildState, id: string): MemberState {
        const member = guild.members.get(this.user(id).id);
        if (!member) throw Refusal.unknown('member');
        return member;
    }

    public role(guild: GuildState, id: string): APIRole {
        const role = guild.roles.get(id);
        if (!role) throw Refusal.unknown('role');
        return role;
    }

    public channel(id: string): ChannelState {
        const channel = this.channels.get(id);
        if (!channel) throw Refusal.unknown('channel');
        return channel;
    }

    public message(channel: ChannelState, id: string): MessageState {
        const message = this.messages.get(id);
        if (message?.data.channel_id !== channel.id) throw Refusal.unknown('message');
        if (message.visibleTo === undefined) return message;
        throw Refusal.unknown('message', "It's ephemeral, and Discord can only find one through its interaction.");
    }

    // a thread uses the overwrites and the age restriction of its parent channel
    public withSettings(channel: ChannelState): ChannelState {
        return isThread(channel) && channel.parent_id !== null ? this.channel(channel.parent_id) : channel;
    }

    public permissionsIn(channel: ChannelState, userId: string): bigint {
        const guild = this.guildOf(channel);
        if (!guild) {
            const isInDm = userId === this.bot.id || userId === channel.recipient?.id;
            return isInDm ? DM_PERMISSIONS : NO_PERMISSIONS;
        }
        const member = guild.members.get(userId);
        if (!member) return NO_PERMISSIONS;
        const held = channelPermissions(guild, member, this.withSettings(channel));
        const isInvited =
            channel.type !== ChannelType.PrivateThread ||
            channel.thread?.members.has(userId) === true ||
            hasAll(held, PermissionFlagsBits.ManageThreads);
        return isInvited ? held : NO_PERMISSIONS;
    }

    public missingIn(channel: ChannelState, userId: string, names: readonly PermissionName[]): PermissionName[] {
        const held = this.permissionsIn(channel, userId);
        return names.filter((name) => !hasAll(held, PermissionFlagsBits[name]));
    }

    public canSee(channel: ChannelState, userId: string): boolean {
        if (this.missingIn(channel, userId, ['ViewChannel']).length === 0) return true;
        if (channel.type !== ChannelType.GuildCategory) return false;
        // Discord also shows a category to anyone who can see a channel in it
        return this.channels.values().some((inside) => inside.parent_id === channel.id && this.canSee(inside, userId));
    }

    public emitMemberUpdate(guild: GuildState, member: MemberState): void {
        this.emit(GatewayDispatchEvents.GuildMemberUpdate, { guild_id: guild.id, ...memberPayload(member) });
    }

    public emitRoleUpdate(guild: GuildState, role: APIRole): void {
        this.emit(GatewayDispatchEvents.GuildRoleUpdate, { guild_id: guild.id, role: rolePayload(role) });
    }
}
