import { BuilderComponent, RegisterCommand } from '@seedcord/http';

@RegisterCommand('global')
export class Suggest extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('suggest')
            .setDescription('Suggest something for the server')
            .addStringOption((option) => option.setName('idea').setDescription('Your idea').setRequired(true));
    }
}
