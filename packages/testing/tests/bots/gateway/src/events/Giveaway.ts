import { setTimeout } from 'node:timers/promises';

import { EventHandler, RegisterEvent } from '@seedcord/gateway';
import { ActionRowBuilder, Events } from 'discord.js';

import { EnterButton } from '#components/EnterButton';

import { EnterHandler } from '../handlers/EnterHandler';

import type { ButtonBuilder } from 'discord.js';

const OPEN_MS = 60 * 1000;
const DATABASE_MS = 100;

@RegisterEvent([Events.MessageCreate])
export class Giveaway extends EventHandler<Events.MessageCreate> {
    public async execute(): Promise<void> {
        const [{ content, channel }] = this.event;
        if (content !== '!giveaway' || !channel.isSendable()) return;
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new EnterButton().component);
        const message = await channel.send({ content: 'Win a melon!', components: [row] });
        await setTimeout(DATABASE_MS);
        await message.edit('Win a melon! You have a minute.');
        await setTimeout(OPEN_MS);
        const names = EnterHandler.namesByMessage.get(message.id) ?? [];
        await channel.send(`Entries: ${names.join(', ')}`);
    }
}
