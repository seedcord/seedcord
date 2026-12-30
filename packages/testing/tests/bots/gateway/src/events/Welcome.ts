import { Emojis, EventHandler, RegisterEvent } from '@seedcord/gateway';
import { Events } from 'discord.js';

@RegisterEvent([Events.GuildMemberAdd])
export class Welcome extends EventHandler<Events.GuildMemberAdd> {
    public async execute(): Promise<void> {
        const [member] = this.event;
        const general = member.guild.channels.cache.find(({ name }) => name === 'general');
        if (general?.isSendable()) await general.send(`Welcome <@${member.id}>! ${Emojis.Wave.toString()}`);
    }
}
