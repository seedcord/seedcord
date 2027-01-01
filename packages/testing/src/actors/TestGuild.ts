import { ChannelType, GatewayDispatchEvents } from 'discord-api-types/v10';

import { channelName } from '#src/discord/channelName';
import { hasMessages, isForum, requireCategory, requireChannelLimits } from '#src/discord/channelRules';
import { givePersonalRole } from '#src/discord/givePersonalRole';
import { findInvite } from '#src/discord/invites';
import { guildPayload, memberPayload } from '#src/discord/payloads';
import { bitsOf, isThread } from '#src/discord/permissions';
import { requireList } from '#src/discord/requireList';
import { positionBelow } from '#src/discord/roles';
import { channelFields, createChannel } from '#src/discord/routes/channelRoutes';
import { changedEmoji } from '#src/discord/routes/emojiRoutes';
import { memberBody } from '#src/discord/routes/memberRoutes';
import { roleBody, roleFields } from '#src/discord/routes/roleRoutes';
import { validate } from '#src/discord/schemas/validate';
import { setupProblem } from '#src/setupProblem';

import { ownGetters } from './ownGetters';
import { nameOf, personNamed } from './personNamed';
import { requireAccepted } from './requireAccepted';
import { requireMemberRole } from './requireMemberRole';

import type { GuildState, InviteState, MemberState } from '#src/discord/state';
import type { ChannelOptions, IdOption, JoinOptions, MemberOptions, RoleOptions } from './setupOptions';
import type { TestChannel } from './TestChannel';
import type { TestMember } from './TestMember';
import type { TestRole } from './TestRole';
import type { TestUser } from './TestUser';
import type { Views } from './Views';
import type { APIGuild } from 'discord-api-types/v10';

export interface TestEmoji {
    readonly id: string;
    readonly name: string;
    /** The text that shows the emoji in a message, like `<:party:123>`. */
    readonly mention: string;
}

/**
 * A server that the bot is in. It starts with an owner and a `#general` channel. The bot can see channels and send
 * messages there. Give it more permissions with `guild.bot.grant()`.
 */
export class TestGuild {
    readonly #views: Views;
    readonly #guild: GuildState;

    /** @internal */
    constructor(views: Views, guild: GuildState) {
        this.#views = views;
        this.#guild = guild;
        ownGetters(this, 'name', 'id');
    }

    /** The server's id. */
    public get id(): string {
        return this.#guild.id;
    }

    /** The server's name. */
    public get name(): string {
        return this.#guild.name;
    }

    /** What Discord's API returns for this server. Use it for anything that this class doesn't cover. */
    public get data(): Readonly<APIGuild> {
        // justified: guildPayload() builds what the API answers with
        return guildPayload(this.#views.session.world, this.#guild) as APIGuild;
    }

    /** The bot as a member of this server. */
    public get bot(): TestMember {
        return this.#views.member(this.#guild, this.#views.session.world.bot);
    }

    /** The member who owns the server. They have every permission. */
    public get owner(): TestMember {
        return this.#views.member(this.#guild, this.#views.session.world.user(this.#guild.ownerId));
    }

    /** The role that every member has. */
    public get everyone(): TestRole {
        return this.#views.role(this.#guild, this.id);
    }

    /** The channel that members act in unless you pick one. In a new server, it's also the system channel. */
    public get general(): TestChannel {
        const first = this.#firstTextChannel;
        if (first) return first;
        throw setupProblem(`Someone deleted every channel in ${this.name} that people can write in.`);
    }

    /** Every member, the owner and the bot included. */
    public get members(): readonly TestMember[] {
        return this.#guild.members
            .values()
            .map(({ user }) => this.#views.member(this.#guild, user))
            .toArray();
    }

    /** Every role in the server, `@everyone` and the bot's own role included. */
    public get roles(): readonly TestRole[] {
        return this.#guild.roles
            .keys()
            .map((id) => this.#views.role(this.#guild, id))
            .toArray();
    }

    /** Every channel, without threads. A channel lists its own `threads`. */
    public get channels(): readonly TestChannel[] {
        const channels = this.#views.session.world.channelsOf(this.#guild).filter((channel) => !isThread(channel));
        return channels.map((channel) => this.#views.channel(channel));
    }

    /** Everyone who is banned from the server. */
    public get bans(): readonly TestUser[] {
        return this.#guild.bans
            .values()
            .map(({ user }) => this.#views.personIn(this.#guild, user))
            .toArray();
    }

    /**
     * Why someone is banned, or `null` when the ban doesn't have a reason.
     *
     * @throws A {@link SeedcordError} if they aren't banned from the server.
     */
    public banReason(person: TestUser): string | null {
        const ban = this.#guild.bans.get(person.id);
        if (!ban) throw setupProblem(`${person.name} isn't banned from ${this.name}.`);
        return ban.reason;
    }

    /**
     * Adds a member who is already in the server. The bot doesn't get an event for them. Use `join()` to
     * test what the bot does when someone joins. If your bot reads discord.js's `memberCount`, add the members before the
     * bot starts because discord.js only counts them then.
     *
     * @example
     * ```ts
     * const alice = guild.member('alice', { permissions: ['BanMembers'] });
     * ```
     *
     * @param person - A name, or someone who is already in the test, like a member of another server.
     * @param options - Their permissions, roles, and account.
     * @throws A {@link SeedcordError} if the server already has a member with that name.
     * @throws A {@link SeedcordError} if the person is banned from the server.
     * @throws A {@link SeedcordError} if one of the roles isn't in this server, or if it's `@everyone` or the role of a bot.
     * @throws A {@link SeedcordError} if Discord doesn't accept the nickname.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     * @throws A {@link SeedcordError} if you pass `createdAt` or `bot` for someone who's already in the test.
     * @throws A {@link SeedcordError} if you pass a person together with an `id` that isn't theirs.
     */
    public member(person: string | TestUser, options: MemberOptions = {}): TestMember {
        const { user } = this.#views.session.setUp(() => this.#addMember(person, options));
        return this.#views.member(this.#guild, user);
    }

    /**
     * Someone joins the server. A gateway bot with the `GuildMembers` intent gets the event. If the test already has
     * someone with that name, like a member who left or a member of another server, the same person joins. To add the
     * bot back after it left, use `discord.join()`.
     *
     * @example
     * ```ts
     * // an account that is one hour old
     * await guild.join('raider', { createdAt: new Date(Date.now() - 60 * 60 * 1000) });
     * ```
     *
     * @param person - A name, or someone who is already in the test.
     * @param options - Their permissions, roles, and account, and the invite that they use.
     * @throws A {@link SeedcordError} if the server already has a member with that name.
     * @throws A {@link SeedcordError} if the person is banned from the server.
     * @throws A {@link SeedcordError} if one of the roles isn't in this server, or if it's `@everyone` or the role of a bot.
     * @throws A {@link SeedcordError} if Discord doesn't accept the nickname.
     * @throws A {@link SeedcordError} if the invite doesn't work.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     * @throws A {@link SeedcordError} if you pass `createdAt` or `bot` for someone who's already in the test.
     * @throws A {@link SeedcordError} if you pass a person together with an `id` that isn't theirs.
     */
    public join(person: string | TestUser, { invite: code, ...options }: JoinOptions = {}): Promise<TestMember> {
        const { session } = this.#views;
        const join = (): MemberState => {
            const invite = code === undefined ? undefined : this.#invite(code);
            const added = this.#addMember(person, { ...options, joinedAt: new Date() });
            if (invite) invite.uses += 1;
            session.world.emit(GatewayDispatchEvents.GuildMemberAdd, {
                guild_id: this.id,
                ...memberPayload(added)
            });
            return added;
        };
        return session.actions.run('guild.join()', async () => {
            const { user } = await session.change(`${nameOf(person)} joined`, join);
            return this.#views.member(this.#guild, user);
        });
    }

    /**
     * Creates a role. To look one up, search `guild.roles`.
     *
     * @throws A {@link SeedcordError} if the server already has a role with that name and you don't pass an `id`.
     * @throws A {@link SeedcordError} if Discord doesn't accept a role like this one.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     */
    public role(name: string, options: RoleOptions = {}): TestRole {
        const { id, permissions = [], aboveBot = false, data } = options;
        const { session } = this.#views;
        const fields = requireAccepted(`the role "${name}"`, () => roleFields(validate(roleBody, { ...data, name })));
        this.#requireNew('a role', this.roles, { name: fields.name, id }, (found) =>
            found === this.everyone ? 'Get it with guild.everyone' : byName('roles', found.name)
        );
        const role = session.setUp(() => {
            const top = Math.max(...this.#guild.roles.values().map(({ position }) => position));
            return session.world.addRole(this.#guild, {
                ...fields,
                permissions: bitsOf(permissions),
                ...(id !== undefined && { id }),
                position: aboveBot ? top + 1 : positionBelow(this.#guild)
            });
        });
        return this.#views.role(this.#guild, role.id);
    }

    /**
     * Creates a channel. Search `guild.channels` to find an existing one, like a ticket from your bot.
     *
     * @example
     * ```ts
     * const log = guild.channel('mod-log', { id: Vars.modLogChannelId });
     * ```
     *
     * @throws A {@link SeedcordError} if the server already has a channel of that type and name, and you don't pass
     *   an `id`.
     * @throws A {@link SeedcordError} if Discord doesn't accept a channel like this one.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     */
    public channel(name: string, options: ChannelOptions = {}): TestChannel {
        const { id, type = ChannelType.GuildText, parent, tags = [], data } = options;
        const { session } = this.#views;
        requireList('tags', tags, "['bug', 'question']");
        if (tags.length > 0 && !isForum({ type })) {
            throw setupProblem(`The channel "${name}" can't have tags. Only a forum or a media channel has them.`);
        }
        const fields = requireAccepted(`the channel "${name}"`, () => {
            const available = tags.map((tag) => ({ name: tag }));
            const sent = { ...data, name, type, parent_id: parent?.id, available_tags: available };
            const body = validate(createChannel, sent);
            requireChannelLimits(type, body);
            requireCategory(session.world, this.#guild, { type, parent_id: body.parent_id });
            return { ...channelFields(body), name: channelName(type, body.name) };
        });
        const sameType = this.channels.filter(({ state }) => state.type === type);
        this.#requireNew('a channel', sameType, { name: fields.name, id }, (found) =>
            found === this.#firstTextChannel ? 'Get it with guild.general' : byName('channels', found.name)
        );
        const channel = session.setUp(() => {
            const added = session.world.addChannel(this.#guild, fields.name, type, {
                ...fields,
                ...(id !== undefined && { id })
            });
            session.world.gatewayChannels.emit(GatewayDispatchEvents.ChannelCreate, added);
            return added;
        });
        return this.#views.channel(channel);
    }

    /**
     * Adds a custom emoji to the server. You need this when your bot has an emoji's id in its code. Every emoji
     * in your bot's `emojis` config is already there. If a gateway bot is already running, it only gets the new emoji
     * with the `GuildExpressions` intent.
     *
     * Your bot needs `ManageGuildExpressions` to change or delete this emoji because the server's owner made it.
     *
     * @example
     * ```ts
     * guild.emoji('party', { id: Vars.partyEmojiId });
     * ```
     *
     * @throws A {@link SeedcordError} if the server already has an emoji with that name and you don't pass an `id`.
     * @throws A {@link SeedcordError} if Discord doesn't accept the name.
     * @throws A {@link SeedcordError} if something else in the test has that id.
     */
    public emoji(name: string, { id }: IdOption = {}): TestEmoji {
        const { session } = this.#views;
        const existing = session.world.emojis.of(this.id);
        const howToGet = "Use the object from the first guild.emoji() call, or your bot's Emojis if its config has it";
        this.#requireNew('an emoji', existing, { name, id }, () => howToGet);
        requireAccepted(`an emoji with the name "${name}"`, () => validate(changedEmoji, { name }));
        const emoji = session.setUp(() => session.world.addEmoji(this.id, { name, id }));
        return { id: emoji.id, name, mention: `<:${name}:${emoji.id}>` };
    }

    get #firstTextChannel(): TestChannel | undefined {
        return this.channels.find(({ state }) => hasMessages(state));
    }

    #addMember(person: string | TestUser, options: MemberOptions): MemberState {
        const { roles = [], permissions = [], nickname, joinedAt } = options;
        const { world } = this.#views.session;
        const name = nameOf(person);
        if (this.#guild.members.values().some(({ user }) => user.username === name)) {
            throw setupProblem(
                `${this.name} already has a member named ${name}. Get them with guild.members.find(({ name }) => name === '${name}').`
            );
        }
        requireList('roles', roles, '[role]');
        for (const role of roles) requireMemberRole(this.#guild, role);
        const { nick = null } = requireAccepted(`the nickname of ${name}`, () =>
            validate(memberBody, { nick: nickname })
        );
        const bits = bitsOf(permissions);
        const user = personNamed(world, person, options);
        if (user.id === world.bot.id) throw setupProblem(`To add ${name} back to ${this.name}, use discord.join().`);
        const member = world.addMember(this.#guild, user, joinedAt);
        member.roles.push(...new Set(roles.map((role) => role.id)));
        if (permissions.length > 0) givePersonalRole(world, this.#guild, member, bits);
        member.nick = nick;
        return member;
    }

    #invite(code: string): InviteState {
        const invite = findInvite(this.#views.session.world, code);
        if (invite?.guildId === this.id) return invite;
        throw setupProblem(
            `${this.name} doesn't have a working invite "${code}". Check the code. An invite also stops working when it has expired, when someone deletes it, or when people have used it as often as it allows.`
        );
    }

    // Discord allows the same name twice. this throws because it's usually a mistake in the test
    #requireNew<Existing extends { readonly name: string | null }>(
        kind: 'a channel' | 'a role' | 'an emoji',
        existing: readonly Existing[],
        { name, id }: { name: string | undefined; id: string | undefined },
        howToGet: (found: Existing) => string
    ): void {
        const found = id === undefined && existing.find((other) => other.name === name);
        if (!found) return;
        throw setupProblem(
            `${this.name} already has ${kind} named ${found.name}. ${howToGet(found)}. To make a second one with that name, pass an id.`
        );
    }
}

function byName(list: 'channels' | 'roles', name: string): string {
    return `Get it with guild.${list}.find(({ name }) => name === '${name}')`;
}
