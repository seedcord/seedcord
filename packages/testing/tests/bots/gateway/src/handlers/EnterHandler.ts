import { setTimeout } from 'node:timers/promises';

import { ButtonHandler, ButtonRoute } from '@seedcord/gateway';

import { EnterGiveaway } from '#components/EnterButton';

const DATABASE_MS = 300;

@ButtonRoute(EnterGiveaway)
export class EnterHandler extends ButtonHandler<[typeof EnterGiveaway]> {
    public static readonly namesByMessage = new Map<string, string[]>();

    public async execute(): Promise<void> {
        const { message, user } = this.event;
        const names = [...(EnterHandler.namesByMessage.get(message.id) ?? []), user.username];
        EnterHandler.namesByMessage.set(message.id, names);
        await this.reply('Saving...');
        await message.edit(`Win a melon! Entries so far: ${String(names.length)}`);
        await setTimeout(DATABASE_MS);
        await this.edit('You are in.');
    }
}
