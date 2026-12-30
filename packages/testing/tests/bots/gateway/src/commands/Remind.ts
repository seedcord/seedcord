import { BuilderComponent, RegisterCommand } from '@seedcord/gateway';
import { ApplicationIntegrationType, InteractionContextType } from 'discord.js';

@RegisterCommand('global')
export class Remind extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('remind')
            .setDescription('Get a reminder later')
            .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
            .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
            .addIntegerOption((option) => option.setName('seconds').setDescription('When').setRequired(true));
    }
}
