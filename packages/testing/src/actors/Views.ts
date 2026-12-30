import { Browser } from '#src/session/Browser';

import { ownGetters } from './ownGetters';
import { restOf } from './restOf';
import { TestChannel } from './TestChannel';
import { TestGuild } from './TestGuild';
import { TestMember } from './TestMember';
import { PRINTED, TestMessage } from './TestMessage';
import { TestRole } from './TestRole';
import { TestUser } from './TestUser';
import { UserActions } from './UserActions';

import type { ChannelState, GuildState, MessageState } from '#src/discord/state';
import type { TestSession } from '#src/session/TestSession';
import type { REST } from '@discordjs/rest';
import type { APIRole, APIUser } from 'discord-api-types/v10';

// each thing in Discord has only one object because toContain() compares by identity
export class Views {
    private readonly made = new Map<unknown, unknown>();

    constructor(public readonly session: TestSession) {}

    // a channel, role or message is its own key because a test can delete it and make another one with the same id
    private once<View>(key: string | ChannelState | APIRole | MessageState, make: () => View): View {
        const existing = this.made.get(key);
        // justified: each method below has its own kind of key and its own class
        if (existing !== undefined) return existing as View;
        const made = make();
        this.made.set(key, made);
        return made;
    }

    public guild(guild: GuildState): TestGuild {
        return this.once(`guild:${guild.id}`, () => new TestGuild(this, guild));
    }

    public channel(channel: ChannelState): TestChannel {
        return this.once(channel, () => new TestChannel(this, channel));
    }

    public role(guild: GuildState, id: string): TestRole {
        const role = this.session.world.role(guild, id);
        return this.once(role, () => new TestRole(this, guild, role));
    }

    public message(message: MessageState): TestMessage {
        return this.once(message, () => {
            const view = new TestMessage(this, () => message);
            ownGetters(view, ...PRINTED);
            return view;
        });
    }

    // TestUser can't import UserActions because that would be a circular import, through optionValue.ts
    public actions(user: APIUser, channel: () => ChannelState): UserActions {
        return new UserActions(this, user, channel);
    }

    public browser(user: APIUser): Browser {
        return this.once(`browser:${user.id}`, () => new Browser(this.session, user));
    }

    public rest(user: APIUser): REST {
        return this.once(`rest:${user.id}`, () => restOf(this.session, user));
    }

    public user(user: APIUser): TestUser {
        // the name is in the key because a webhook can send each message under another one
        return this.once(
            `user:${user.id}:${user.username}`,
            () => new TestUser(this, user, () => this.session.world.dmWith(user))
        );
    }

    public member(guild: GuildState, user: APIUser): TestMember {
        return this.once(memberKey(guild, user), () => new TestMember(this, user, guild));
    }

    public personIn(guild: GuildState | undefined, user: APIUser): TestUser {
        if (!guild) return this.user(user);
        const account = guild.members.get(user.id)?.user;
        // after a kick or a ban, this still returns the member object that the test already has
        const wasMember = this.made.has(memberKey(guild, user));
        return account || wasMember ? this.member(guild, account ?? user) : this.user(user);
    }
}

function memberKey(guild: GuildState, user: APIUser): string {
    return `member:${guild.id}:${user.id}`;
}
