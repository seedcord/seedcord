import { EventHandler, RegisterEvent, waitUntil } from '@seedcord/gateway';
import { Events } from 'discord.js';

import { query } from '../query';

import type { SendableChannels } from 'discord.js';

const HOUR_MS = 60 * 60 * 1000;

@RegisterEvent([Events.ClientReady])
export class Status extends EventHandler<Events.ClientReady> {
    public async execute(): Promise<void> {
        const [client] = this.event;
        const status = client.channels.cache.find((channel) => 'name' in channel && channel.name === 'status');
        if (!status?.isSendable()) return;
        await query('slow');
        await status.send('Online');
        setInterval(() => waitUntil(this.report(status)), HOUR_MS);
    }

    private async report(status: SendableChannels): Promise<void> {
        await query('slow');
        await status.send('Still online');
    }
}
