import { EventHandler, RegisterEvent } from '@seedcord/gateway';
import { ChannelType, Events } from 'discord.js';

@RegisterEvent([Events.VoiceStateUpdate])
export class JoinToCreate extends EventHandler<Events.VoiceStateUpdate> {
    public async execute(): Promise<void> {
        const [before, after] = this.event;
        if (after.channel?.name === 'Join to create' && after.member) {
            const name = `${after.member.user.username}'s room`;
            const room = await after.guild.channels.create({ name, type: ChannelType.GuildVoice });
            await after.member.voice.setChannel(room);
        }
        if (before.channel?.name.endsWith("'s room") && before.channel.members.size === 0)
            await before.channel.delete();
    }
}
