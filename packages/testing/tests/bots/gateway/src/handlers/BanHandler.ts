import { Emojis, getConfirmation, SlashHandler, SlashRoute } from '@seedcord/gateway';
import { TextDisplayBuilder } from 'discord.js';

import { Vars } from '../Vars';

@SlashRoute('ban')
export class BanHandler extends SlashHandler<'ban'> {
    public async execute(): Promise<void> {
        const target = this.event.options.getUser('target', true);
        const reason = this.event.options.getString('reason') ?? 'no reason';
        const done = new TextDisplayBuilder().setContent(`Banned ${target.username}.`);
        const confirmed = await getConfirmation(this, `Ban ${target.username}?`, { onConfirm: { components: [done] } });
        if (!confirmed) return;
        await this.event.guild.bans.create(target, { reason });
        const modLog = this.event.guild.channels.cache.get(Vars.modLog);
        if (modLog?.isSendable()) await modLog.send(`${Emojis.Banned.toString()} ${target.username}: ${reason}`);
    }
}
