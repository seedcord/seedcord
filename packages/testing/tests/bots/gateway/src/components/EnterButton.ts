import { BuilderComponent, CustomId } from '@seedcord/gateway';
import { ButtonStyle } from 'discord.js';

export const EnterGiveaway = new CustomId('giveaway-enter');

export class EnterButton extends BuilderComponent<'button'> {
    constructor() {
        super('button');
        this.instance.setCustomId(EnterGiveaway.encode({})).setLabel('Enter').setStyle(ButtonStyle.Primary);
    }
}
