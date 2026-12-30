import { BuilderComponent, RegisterCommand } from '@seedcord/http';

@RegisterCommand('global')
export class Servers extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance.setName('servers').setDescription('List the servers you are in');
    }
}
