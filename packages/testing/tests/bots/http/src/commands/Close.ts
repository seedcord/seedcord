import { BuilderComponent, RegisterCommand } from '@seedcord/http';

@RegisterCommand('global')
export class Close extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance.setName('close').setDescription('Delete this channel in ten seconds');
    }
}
