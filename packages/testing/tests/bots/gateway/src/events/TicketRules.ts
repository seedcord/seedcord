import { EventHandler, RegisterEvent } from '@seedcord/gateway';
import { Events } from 'discord.js';

@RegisterEvent([Events.ChannelCreate])
export class TicketRules extends EventHandler<Events.ChannelCreate> {
    public async execute(): Promise<void> {
        const [channel] = this.event;
        if (channel.name.startsWith('ticket-') && channel.isSendable()) await channel.send('Read the rules');
    }
}
