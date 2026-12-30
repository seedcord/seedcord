import { BuilderComponent, RegisterCommand } from '@seedcord/http';

@RegisterCommand('global')
export class Countdown extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('countdown')
            .setDescription('Count down from ten')
            .addIntegerOption((option) => option.setName('seconds').setDescription('Start from another number'));
    }
}
