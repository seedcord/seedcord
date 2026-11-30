import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';

@RegisterCommand()
export class TagCommand extends BuilderComponent<'command'> {
    constructor() {
        super('command');

        this.instance
            .setName('tag')
            .setDescription('Post a saved tag')
            .addStringOption((option) =>
                option.setName('name').setDescription('The tag to post').setRequired(true).setAutocomplete(true)
            );
    }
}
