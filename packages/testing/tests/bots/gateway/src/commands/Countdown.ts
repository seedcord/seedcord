import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';

import { Vars } from '../Vars';

@RegisterCommand('guild', [Vars.homeServer])
export class Countdown extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance.setName('countdown').setDescription('Count down from ten');
    }
}
