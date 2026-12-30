import { Notice, SlashHandler, SlashRoute } from '@seedcord/gateway';
import { TextDisplayBuilder } from 'discord.js';

import { Unban } from '../tasks/Unban';

import type { ReplyResponse } from '@seedcord/gateway';

class CannotBan extends Notice {
    constructor(private readonly username: string) {
        super(`the bot can't ban ${username}`);
    }

    public override render(): ReplyResponse {
        return { components: [new TextDisplayBuilder().setContent(`I can't ban ${this.username}.`)] };
    }
}

@SlashRoute('tempban')
export class TempBanHandler extends SlashHandler<'tempban'> {
    public async execute(): Promise<void> {
        const { guild, guildId } = this.event;
        const { id: userId, username } = this.options.getUser('target');
        if (guild.members.resolve(userId)?.bannable === false) throw new CannotBan(username);
        await this.core.tasks.schedule(Unban, { in: '1d', data: { guildId, userId } });
        await guild.bans.create(userId);
        await this.reply('Banned for a day.');
    }
}
