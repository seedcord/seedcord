import { BuilderComponent, RegisterCommand } from '@seedcord/http';
import { ApplicationIntegrationType, InteractionContextType } from 'discord-api-types/v10';

@RegisterCommand('global')
export class Appeal extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance
            .setName('appeal')
            .setDescription('Appeal a ban')
            .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM)
            .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall);
    }
}
