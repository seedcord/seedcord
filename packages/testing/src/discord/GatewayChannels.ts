import { ChannelFlags, GatewayDispatchEvents, OverwriteType, PermissionFlagsBits } from 'discord-api-types/v10';

import { newChannel } from './newChannel';

import type { EventFeed } from './EventFeed';
import type { ChannelState } from './state';
import type { World } from './World';

export type ChannelEvent =
    | GatewayDispatchEvents.ChannelCreate
    | GatewayDispatchEvents.ChannelUpdate
    | GatewayDispatchEvents.ChannelDelete;

// what the gateway sends about channels. REST answers use world.show()
export class GatewayChannels {
    private readonly obfuscated = new Set<ChannelState>();

    constructor(
        private readonly world: World,
        private readonly feed: EventFeed
    ) {}

    public emit(event: ChannelEvent, channel: ChannelState): void {
        this.feed.emit(event, this.show(channel));
    }

    public show(channel: ChannelState): object {
        if (this.isVisible(channel)) {
            this.obfuscated.delete(channel);
            return this.world.show(channel);
        }
        this.obfuscated.add(channel);
        return this.world.show(obfuscate(channel, this.world.requireGuildOf(channel).id));
    }

    // Discord sends the whole channel once the bot can see it, for example after someone gives it a role
    public reveal(): void {
        for (const channel of this.obfuscated) {
            if (!this.world.channels.has(channel.id)) this.obfuscated.delete(channel);
            else if (this.isVisible(channel)) this.emit(GatewayDispatchEvents.ChannelUpdate, channel);
        }
    }

    private isVisible(channel: ChannelState): boolean {
        return this.world.canSee(channel, this.world.bot.id);
    }
}

// https://docs.discord.com/developers/resources/channel#channel-object-obfuscated-channels
function obfuscate({ id, type, position, parent_id: parentId, flags }: ChannelState, guildId: string): ChannelState {
    const deny = String(PermissionFlagsBits.ViewChannel);
    return newChannel({
        id,
        type,
        guild_id: guildId,
        position,
        parent_id: parentId,
        name: '___hidden___',
        flags: flags | ChannelFlags.ChannelObfuscated,
        permission_overwrites: [{ id: guildId, type: OverwriteType.Role, allow: '0', deny }]
    });
}
