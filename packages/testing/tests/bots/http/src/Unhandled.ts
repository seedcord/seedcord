import { InteractionHandler } from '@seedcord/http';

import type { Repliables } from '@seedcord/http';

export class Unhandled extends InteractionHandler<Repliables> {
    public async execute(): Promise<void> {
        await this.reply('This button is too old.');
    }
}
