import { EventHandler, RegisterEvent, WebhookEvents } from '@seedcord/gateway';
import { Events } from 'discord.js';

type JoinEvents = typeof WebhookEvents.ApplicationAuthorized | Events.GuildCreate;

// adding the bot to a server sends guildCreate over the websocket and applicationAuthorized as a webhook
@RegisterEvent([WebhookEvents.ApplicationAuthorized], [Events.GuildCreate])
export class ServerJoins extends EventHandler<JoinEvents> {
    public async execute(): Promise<void> {
        await this.match({
            [WebhookEvents.ApplicationAuthorized]: ({ guild }) => {
                this.logger.info(`webhook: authorized in ${guild?.name ?? 'a user account'}`);
            },
            [Events.GuildCreate]: (guild) => {
                this.logger.info(`websocket: joined ${guild.name} with ${String(guild.memberCount)} members`);
            }
        });
    }
}
