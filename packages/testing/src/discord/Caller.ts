import { AsyncLocalStorage } from 'node:async_hooks';

import { bitsOf, describeMissing, guildPermissions, hasAll, isVoice, timeoutEnd } from './permissions';
import { Refusal } from './Refusal';
import { compareRoles } from './roles';
import { notInPrivateThread } from './threadRules';

import type { PermissionName } from './permissions';
import type { ChannelState, GuildState, MemberState } from './state';
import type { World } from './World';
import type { APIRole, APIUser } from 'discord-api-types/v10';

export class Caller {
    private readonly current = new AsyncLocalStorage<APIUser>();

    constructor(private readonly world: World) {}

    public get user(): APIUser {
        return this.current.getStore() ?? this.world.bot;
    }

    public get isBot(): boolean {
        return this.user.id === this.world.bot.id;
    }

    // for the hint in a refusal
    public get label(): string {
        return this.isBot ? 'The bot' : this.user.username;
    }

    public run<Result>(user: APIUser, call: () => Result): Result {
        return this.current.run(user, call);
    }

    public member(guild: GuildState): MemberState {
        const member = guild.members.get(this.user.id);
        if (!member) throw Refusal.missingAccess(`${this.label} isn't in ${guild.name}.`);
        return member;
    }

    public permissions(guild: GuildState): bigint {
        return guildPermissions(guild, this.member(guild));
    }

    public canSee(channel: ChannelState): boolean {
        return this.world.canSee(channel, this.user.id);
    }

    public missingIn(channel: ChannelState, ...names: PermissionName[]): PermissionName[] {
        return this.world.missingIn(channel, this.user.id, names);
    }

    // only bots have intents
    public requireMembersIntent(): void {
        if (this.isBot) this.world.intents.requireMembers();
    }

    public requireInGuild(guild: GuildState, ...names: PermissionName[]): void {
        if (hasAll(this.permissions(guild), bitsOf(names))) return;
        throw Refusal.forbidden(this.explain(`${this.label} needs ${names.join(', ')}.`, names, guild));
    }

    public requireInChannel(channel: ChannelState, ...names: PermissionName[]): void {
        const missing = this.missingIn(channel, 'ViewChannel', ...names);
        if (missing.length === 0) return;
        const guild = this.world.guildOf(channel);
        if (guild) this.member(guild); // throws a clearer error for someone who isn't in the server
        if (!missing.includes('ViewChannel')) {
            if (!guild) throw Refusal.notInDm();
            // Discord ignores someone's other permissions in a voice channel if they don't have Connect
            const isShutOut = isVoice(channel) && this.missingIn(channel, 'Connect').length > 0;
            throw Refusal.forbidden(this.explainInChannel(channel, isShutOut ? ['Connect'] : missing));
        }
        throw Refusal.missingAccess(
            notInPrivateThread(this.label, channel) ?? this.explainInChannel(channel, ['ViewChannel'])
        );
    }

    public explainInChannel(channel: ChannelState, missing: readonly PermissionName[]): string {
        const needs = `${this.label} needs ${missing.join(', ')} in #${channel.name}.`;
        return this.explain(needs, missing, this.world.guildOf(channel));
    }

    public explain(needs: string, names: readonly PermissionName[], guild: GuildState | undefined): string {
        const member = guild?.members.get(this.user.id);
        if (!guild || !member || !this.isBot || timeoutEnd(member)) return describeMissing(needs, member);
        const held = guildPermissions(guild, member);
        const absent = names.filter((name) => !hasAll(held, bitsOf([name])));
        const quoted = (list: readonly PermissionName[]): string => list.map((name) => `'${name}'`).join(', ');
        if (absent.length > 0) {
            return `${needs} If your real bot has that permission in ${guild.name}, call guild.bot.grant(${quoted(absent)}) in the test.`;
        }
        // a bot can lock a channel and then fail to post there. channel.allow() in the test would hide that bug
        return `${needs} It has that permission in ${guild.name}, but the channel's own rules take it away. If your bot set those rules, it locked itself out, so fix the bot. If your real channel allows the bot, call channel.allow(guild.bot, ${quoted(names)}) in the test.`;
    }

    // a member can only act on someone whose highest role is lower
    public isAbove(guild: GuildState, target: MemberState): boolean {
        return target.user.id !== guild.ownerId && this.isAboveRole(guild, this.highestRole(guild, target));
    }

    public requireAbove(guild: GuildState, target: MemberState): void {
        if (!this.isAbove(guild, target)) throw Refusal.roleTooLow(this.label);
    }

    public isAboveRole(guild: GuildState, role: APIRole): boolean {
        if (this.user.id === guild.ownerId) return true;
        return compareRoles(this.highestRole(guild, this.member(guild)), role) > 0;
    }

    public requireAboveRole(guild: GuildState, role: APIRole): void {
        if (!this.isAboveRole(guild, role)) throw Refusal.roleTooLow(this.label);
    }

    private highestRole(guild: GuildState, member: MemberState): APIRole {
        const roles = member.roles.map((id) => this.world.role(guild, id));
        return roles.reduce(
            (highest, role) => (compareRoles(role, highest) > 0 ? role : highest),
            this.world.role(guild, guild.id)
        );
    }
}
