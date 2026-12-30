import { GatewayDispatchEvents } from 'discord-api-types/v10';

import { threadMemberPayload } from './payloads';

import type { ChannelState } from './state';
import type { World } from './World';

export class ThreadMembers {
    constructor(private readonly world: World) {}

    // Discord skips anyone who can't see the parent channel
    public add(channel: ChannelState, userIds: readonly string[]): void {
        const { id, thread } = channel;
        if (!thread) return;
        const joinedAt = new Date().toISOString();
        const added = userIds.filter((userId) => !thread.members.has(userId) && this.canJoin(channel, userId));
        if (added.length === 0) return;
        for (const userId of added) thread.members.set(userId, joinedAt);
        this.changed(channel, { added_members: added.map((userId) => threadMemberPayload(id, userId, joinedAt)) });
    }

    public remove(channel: ChannelState, userId: string): void {
        if (channel.thread?.members.delete(userId)) this.changed(channel, { removed_member_ids: [userId] });
    }

    public canJoin({ parent_id: parentId }: ChannelState, userId: string): boolean {
        return parentId !== null && this.world.canSee(this.world.channel(parentId), userId);
    }

    // Discord sends a bot its own membership again when an archived thread opens
    public announceBot({ id, guild_id: guildId, thread }: ChannelState): void {
        const joinedAt = thread?.members.get(this.world.bot.id);
        if (joinedAt === undefined) return;
        const membership = threadMemberPayload(id, this.world.bot.id, joinedAt);
        this.world.emit(GatewayDispatchEvents.ThreadMemberUpdate, { ...membership, guild_id: guildId });
    }

    private changed({ id, guild_id: guildId, thread }: ChannelState, change: object): void {
        this.world.emit(GatewayDispatchEvents.ThreadMembersUpdate, {
            id,
            guild_id: guildId,
            member_count: thread?.members.size,
            ...change
        });
    }
}
