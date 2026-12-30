import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';

@RegisterCommand('global')
export class Poll extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('poll')
            .setDescription('Ask a question')
            .addStringOption((option) => option.setName('question').setDescription('The question').setRequired(true));
    }
}
