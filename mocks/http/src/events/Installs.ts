import { EventHandler, RegisterEvent, WebhookEvents } from '@seedcord/http';

type InstallEvents = typeof WebhookEvents.ApplicationAuthorized | typeof WebhookEvents.ApplicationDeauthorized;

@RegisterEvent([WebhookEvents.ApplicationAuthorized], [WebhookEvents.ApplicationDeauthorized])
export class Installs extends EventHandler<InstallEvents> {
    public async execute(): Promise<void> {
        await this.match({
            [WebhookEvents.ApplicationAuthorized]: ({ user, guild }, sentAt) => {
                this.logger.info(
                    `${user.username} installed the app in ${guild?.name ?? 'their account'} at ${sentAt.toISOString()}`
                );
            },
            [WebhookEvents.ApplicationDeauthorized]: ({ user }, sentAt) => {
                this.logger.info(`${user.username} removed the app at ${sentAt.toISOString()}`);
            }
        });
    }
}
