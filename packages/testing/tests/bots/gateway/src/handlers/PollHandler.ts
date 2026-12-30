import { SlashHandler, SlashRoute } from '@seedcord/gateway';
import { ActionRowBuilder, AttachmentBuilder, EmbedBuilder } from 'discord.js';

import { YesButton } from '#components/YesButton';

import { query } from '../query';

import type { ButtonBuilder } from 'discord.js';

const VOTE_MS = 60 * 1000;

@SlashRoute('poll')
export class PollHandler extends SlashHandler<'poll'> {
    public async execute(): Promise<void> {
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new YesButton().component);
        const embed = new EmbedBuilder().addFields({ name: this.options.getString('question'), value: 'Vote below' });
        const { resource } = await this.event.reply({ embeds: [embed], components: [row], withResponse: true });
        const collector = resource?.message?.createMessageComponentCollector({ time: VOTE_MS });
        collector?.on('collect', (click) => {
            void query('quick').then(() => click.reply('Counted.'));
        });
        collector?.on('end', () => void this.event.editReply({ content: 'Voting is over.', components: [] }));
        await query('quick');
        const rules = new AttachmentBuilder(Buffer.from('One vote each.'), { name: 'rules.txt' });
        await this.event.followUp({ content: 'You have a minute.', files: [rules] });
    }
}
