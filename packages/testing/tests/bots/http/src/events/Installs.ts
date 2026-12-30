import { EventHandler, RegisterEvent, WebhookEvents } from '@seedcord/http';
import { ChannelType, Routes } from 'discord-api-types/v10';

import type { RESTGetAPIGuildChannelsResult, RESTPostAPIChannelWebhookResult } from 'discord-api-types/v10';

@RegisterEvent([WebhookEvents.ApplicationAuthorized])
export class Installs extends EventHandler<WebhookEvents.ApplicationAuthorized> {
    public async execute(): Promise<void> {
        const [{ guild, user }, sentAt] = this.event;
        if (!guild) return;

        const { rest } = this.core;
        const channels = (await rest.get(Routes.guildChannels(guild.id))) as RESTGetAPIGuildChannelsResult;
        const channel = channels.find(({ type }) => type === ChannelType.GuildText);
        if (!channel) return;
        const webhook = (await rest.post(Routes.channelWebhooks(channel.id), {
            body: { name: 'News' }
        })) as RESTPostAPIChannelWebhookResult;
        await rest.post(Routes.webhook(webhook.id, webhook.token), {
            auth: false,
            body: { content: `${sentAt.toISOString().slice(0, 10)}: thanks for adding me, ${user.username}!` }
        });
    }
}
