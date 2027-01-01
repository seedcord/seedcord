import { BuilderComponent, Emojis, RegisterCommand } from '@seedcord/gateway';

export const PARTNER_SERVER = '1195232619718254700';

@RegisterCommand('guild', ['config', PARTNER_SERVER])
export class Poll extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('poll')
            .setDescription(`Ask a question (${Emojis.Wave.name})`)
            .addStringOption((option) => option.setName('question').setDescription('The question').setRequired(true));
    }
}
