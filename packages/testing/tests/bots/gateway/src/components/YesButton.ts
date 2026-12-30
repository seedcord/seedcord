import { BuilderComponent, CustomId } from '@seedcord/gateway';
import { ButtonStyle } from 'discord.js';

export const PollVote = new CustomId('poll-vote');

export class YesButton extends BuilderComponent<'button'> {
    constructor() {
        super('button');
        this.instance.setCustomId(PollVote.encode({})).setLabel('Yes').setStyle(ButtonStyle.Primary);
    }
}
