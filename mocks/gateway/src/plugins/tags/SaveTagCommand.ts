import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';

@RegisterCommand()
export class SaveTagCommand extends BuilderComponent<'command'> {
    constructor() {
        super('command');

        this.instance
            .setName('tag-save')
            .setDescription('Save a tag that anyone can post')
            .addStringOption((option) => option.setName('name').setDescription('The tag name').setRequired(true))
            .addStringOption((option) => option.setName('text').setDescription('What it posts').setRequired(true));
    }
}
