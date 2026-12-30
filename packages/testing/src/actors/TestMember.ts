import { givePersonalRole } from '#src/discord/givePersonalRole';
import { memberPayload } from '#src/discord/payloads';
import {
    bitsOf,
    describeMissing,
    guildPermissions,
    hasAll,
    isVoice,
    namesOf,
    NO_PERMISSIONS,
    timeoutEnd
} from '#src/discord/permissions';
import { setupProblem } from '#src/setupProblem';

import { requireAccepted } from './requireAccepted';
import { requireChannel } from './requireChannel';
import { requireMember } from './requireMember';
import { requireMemberRole } from './requireMemberRole';
import { TestChannel } from './TestChannel';
import { TestUser } from './TestUser';
import { wrongArgument } from './wrongArgument';

import type { PermissionInput } from '#src/discord/permissions';
import type { ChannelState, GuildState, MemberState } from '#src/discord/state';
import type { TestRole } from './TestRole';
import type { PostOptions } from './UserActions';
import type { Views } from './Views';
import type { APIGuildMember, APIUser } from 'discord-api-types/v10';

/** A member of a server. They act in `guild.general` unless you pick another channel with `in()`. */
export class TestMember extends TestUser {
    readonly #views: Views;
    readonly #user: APIUser;
    readonly #guild: GuildState;
    readonly #picked: ChannelState | undefined;

    /** @internal */
    constructor(views: Views, user: APIUser, guild: GuildState, picked?: ChannelState) {
        super(views, user, () => picked ?? views.guild(guild).general.state);
        this.#views = views;
        this.#user = user;
        this.#guild = guild;
        this.#picked = picked;
    }

    /**
     * The same person in another channel. If the channel is in another server, they act as a member of that server.
     *
     * You get a new object each time. Compare the `id` to check whether two members are the same person.
     *
     * @example
     * ```ts
     * await mod.in(log).send('Done');
     * ```
     */
    public in(channel: TestChannel): TestMember {
        const state = stateOf(channel, 'first');
        const guild = this.#views.session.world.guildOf(state) ?? this.#guild;
        return new TestMember(this.#views, this.#user, guild, state);
    }

    /** Whether the member is in the server. It's `false` after they leave, or after a kick or a ban. */
    public get inServer(): boolean {
        return this.#guild.members.has(this.id);
    }

    /**
     * What Discord's API returns for this member. Use it for anything that this class doesn't cover, like `data.nick`.
     */
    public get data(): Readonly<APIGuildMember> {
        return memberPayload(this.#member);
    }

    /** When the member's timeout ends, or `null` when they aren't timed out. */
    public get timedOutUntil(): Date | null {
        return timeoutEnd(this.#member);
    }

    /** The member's roles, without `@everyone`. This includes the one that `grant()` made for them. */
    public get roles(): readonly TestRole[] {
        return this.#member.roles.map((id) => this.#views.role(this.#guild, id));
    }

    /**
     * Whether the member has a permission across the server, or in one channel. Pick the channel with `in()`, or pass it.
     *
     * @example
     * ```ts
     * expect(bob.can('BanMembers')).toBe(true);
     * expect(bob.can('ViewChannel', ticket)).toBe(false);
     * expect(bob.in(ticket).can('ViewChannel')).toBe(false);
     * ```
     *
     * @throws A {@link SeedcordError} if someone deleted the channel.
     * @throws A {@link SeedcordError} if they aren't in the server, or in the channel's server when you pass one.
     */
    public can(permission: PermissionInput, ...place: [] | [channel: TestChannel]): boolean {
        // an undefined channel is a mistake in the test. stateOf() throws for it
        const channel = place.length === 0 ? this.#picked : stateOf(place[0], 'second');
        const held = channel ? this.#permissionsIn(channel) : guildPermissions(this.#guild, this.#member);
        return hasAll(held, bitsOf([permission]));
    }

    #permissionsIn(channel: ChannelState): bigint {
        const { world } = this.#views.session;
        requireChannel(world, channel);
        const guild = world.guildOf(channel);
        if (guild) requireMember(guild, this.#user);
        return world.permissionsIn(channel, this.id);
    }

    /**
     * Gives the member permissions, through a role that only they have. A gateway bot gets the events
     * for that role if it's already running, like on Discord.
     *
     * That role is lower than the ones that the server already has. To test who ranks higher, create the roles yourself
     * with `guild.role()`.
     */
    public grant(...permissions: PermissionInput[]): void {
        const bits = bitsOf(permissions);
        const role = this.#personalRole ?? this.#addPersonalRole();
        role.grant(bits);
    }

    /**
     * Takes back permissions that `grant()` or `guild.member()` gave. To take away one that everyone has, use
     * `guild.everyone.revoke()`, or `channel.deny()` for one channel.
     *
     * @throws A {@link SeedcordError} if the member also has one of them from another role or as the server's owner.
     */
    public revoke(...permissions: PermissionInput[]): void {
        const personal = this.#personalRole;
        const others = this.#member.roles.filter((id) => id !== personal?.id);
        // a timeout removes the member's permissions until it ends
        const without = { ...this.#member, roles: others, communication_disabled_until: null };
        const kept = guildPermissions(this.#guild, without) & bitsOf(permissions);
        if (kept !== NO_PERMISSIONS) {
            throw setupProblem(
                `${this.name} also has ${namesOf(kept).join(', ')} from another role or as the owner. If everyone has it, call guild.everyone.revoke(), or channel.deny() for one channel.`
            );
        }
        personal?.revoke(...permissions);
    }

    /**
     * Someone gives the member a role. A gateway bot with the `GuildMembers` intent gets the event.
     *
     * discord.js only emits `GuildMemberUpdate` for a member in its cache. Let the member send a message first, or
     * turn on `Partials.GuildMember` in your bot.
     *
     * @throws A {@link SeedcordError} if the role isn't in this server, or if it's `@everyone` or the role of a bot.
     */
    public addRole(role: TestRole): Promise<void> {
        return this.run('addRole', () => this.#changeRoles(role, 'got', (ids) => ids.add(role.id)));
    }

    /**
     * Someone takes a role from the member. A gateway bot with the `GuildMembers` intent gets the event.
     *
     * @throws A {@link SeedcordError} if the role isn't in this server, or if it's `@everyone` or the role of a bot.
     */
    public removeRole(role: TestRole): Promise<void> {
        return this.run('removeRole', () => this.#changeRoles(role, 'lost', (ids) => ids.delete(role.id)));
    }

    /** The voice channel that the member is in, or `null`. */
    public get voiceChannel(): TestChannel | null {
        const id = this.#guild.voice.get(this.id);
        return id === undefined ? null : this.#views.channel(this.#views.session.world.channel(id));
    }

    /**
     * Joins a voice channel, or moves to it from another one. A gateway bot with the `GuildVoiceStates` intent gets
     * the event. If the member is already in that channel, this doesn't do anything.
     *
     * @throws A {@link SeedcordError} if it isn't a voice channel of this server, or if the member can't connect to it.
     * @throws A {@link SeedcordError} if the channel is full and the member can't move members.
     */
    public joinVoice(channel: TestChannel): Promise<void> {
        const { session } = this.#views;
        return this.run('joinVoice', async () => {
            const state = stateOf(channel, 'first');
            if (this.#guild.voice.get(this.id) === state.id) return;
            const problem = this.#voiceProblem(state);
            if (problem !== undefined) throw setupProblem(problem);
            await session.change(`${this.name} joined ${state.name}`, () => {
                session.world.moveVoice(this.#guild, this.#member, state.id);
            });
        });
    }

    /**
     * Leaves the voice channel.
     *
     * @throws A {@link SeedcordError} if the member isn't in one.
     */
    public leaveVoice(): Promise<void> {
        const { session } = this.#views;
        return this.run('leaveVoice', async () => {
            if (!this.#guild.voice.has(this.id)) throw setupProblem(`${this.name} isn't in a voice channel.`);
            await session.change(`${this.name} left voice`, () => {
                session.world.moveVoice(this.#guild, this.#member, null);
            });
        });
    }

    /**
     * The member leaves the server. To test what happens when an admin removes the bot, call `guild.bot.leave()`.
     *
     * @throws A {@link SeedcordError} for the server's owner because Discord doesn't let them leave.
     */
    public leave(): Promise<void> {
        const { session } = this.#views;
        const leave = (): void => session.world.removeMember(this.#guild, this.#member);
        return this.run('leave', () =>
            session.change(`${this.name} left`, () => {
                requireAccepted(`${this.name} leaving ${this.#guild.name}`, leave);
            })
        );
    }

    /**
     * Opens a post in a forum. Pick the forum with `in()`.
     *
     * @example
     * ```ts
     * const forum = guild.channel('help', { type: ChannelType.GuildForum, tags: ['question'] });
     * const post = await alice.in(forum).post('My bot is down', 'It quits.', { tags: ['question'] });
     * ```
     *
     * @returns The post. Its `messages` start with the text.
     * @throws A {@link SeedcordError} if the member isn't in a forum, or if the forum doesn't have one of the tags.
     */
    public post(title: string, text: string, options?: PostOptions): Promise<TestChannel> {
        return this.act('post', (actions) => actions.post(title, text, options));
    }

    #voiceProblem(state: ChannelState): string | undefined {
        const { world } = this.#views.session;
        const { name } = state;
        requireChannel(world, state);
        if (!isVoice(state)) {
            return `${name} isn't a voice channel. Make one with guild.channel(name, { type: ChannelType.GuildVoice }).`;
        }
        const guild = world.requireGuildOf(state);
        if (guild !== this.#guild) {
            return `${name} is a voice channel of ${guild.name}, and ${this.name} acts in ${this.#guild.name}. Pick the member from ${guild.name}.`;
        }
        const missing = world.missingIn(state, this.id, ['ViewChannel', 'Connect']);
        if (missing.length > 0) {
            const needs = `${this.name} can't connect to ${name}. They need ${missing.join(' and ')}.`;
            return describeMissing(needs, this.#member);
        }

        const inside = this.#guild.voice
            .values()
            .filter((id) => id === state.id)
            .toArray();
        // 0 means unlimited
        const isFull = state.user_limit > 0 && inside.length >= state.user_limit;
        const canSkipLimit = world.missingIn(state, this.id, ['MoveMembers']).length === 0;
        return isFull && !canSkipLimit
            ? `${name} is full, and ${this.name} can only join a full channel with MoveMembers.`
            : undefined;
    }

    get #member(): MemberState {
        return requireMember(this.#guild, this.#user);
    }

    async #changeRoles(role: TestRole, verb: 'got' | 'lost', change: (ids: Set<string>) => unknown): Promise<void> {
        requireMemberRole(this.#guild, role);
        const { session } = this.#views;
        await session.change(`${this.name} ${verb} ${role.name}`, () => {
            const ids = new Set(this.#member.roles);
            change(ids);
            this.#member.roles = [...ids];
            session.world.emitMemberUpdate(this.#guild, this.#member);
        });
    }

    get #personalRole(): TestRole | undefined {
        const id = this.#guild.personalRoles.get(this.id);
        return id !== undefined && this.#member.roles.includes(id) ? this.#views.role(this.#guild, id) : undefined;
    }

    #addPersonalRole(): TestRole {
        const { session } = this.#views;
        const { id } = session.setUp(() => {
            const role = givePersonalRole(session.world, this.#guild, this.#member, NO_PERMISSIONS);
            session.world.emitMemberUpdate(this.#guild, this.#member);
            return role;
        });
        return this.#views.role(this.#guild, id);
    }
}

function stateOf(channel: TestChannel, position: 'first' | 'second'): ChannelState {
    if (channel instanceof TestChannel) return channel.state;
    throw wrongArgument(position, 'a channel from guild.channel() or guild.channels', channel);
}
