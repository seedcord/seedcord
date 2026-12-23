import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';

@RegisterCommand()
export class Showcase extends BuilderComponent<'command'> {
    constructor() {
        super('command');

        this.instance
            .setName('showcase')
            .setDescription('Send a card with an overflow menu, a collapsible, and a color picker');
    }
}
