import { setTimeout } from 'node:timers/promises';

import { SlashHandler, SlashRoute } from '@seedcord/gateway';

import { query } from '../query';

const STEP_MS = 5 * 1000;

@SlashRoute('countdown')
export class CountdownHandler extends SlashHandler<'countdown'> {
    public async execute(): Promise<void> {
        await this.reply('10', { ephemeral: false });
        await setTimeout(STEP_MS);
        await query('slow');
        await this.edit('5');
        await setTimeout(STEP_MS);
        await query('slow');
        await this.edit('Liftoff!');
    }
}
