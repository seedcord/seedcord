import { getDevChannel } from './devChannel';

import type { DiscordAnswers } from '#src/answerDiscordOrPlugins';
import type { DiscordEndpoints } from '@seedcord/types/internal';

export type DiscordSubscription = Pick<DiscordEndpoints, 'interactions' | 'webhookTypes'>;

export function subscriptionOf(answers: DiscordAnswers): DiscordSubscription {
    return {
        interactions: answers.interactions !== undefined,
        webhookTypes: answers.webhookEvents?.source.types ?? []
    };
}

export function takesWebhookEvents({ webhookTypes }: DiscordSubscription): boolean {
    return webhookTypes.length > 0;
}

export function discordPostsTo(subscription: DiscordSubscription): boolean {
    return subscription.interactions || takesWebhookEvents(subscription);
}

// the bot sends these again each time a webhook event type gets its first handler because seedcord dev writes them on the dev app
export function reportDiscordEndpoints(answers: DiscordAnswers, port: number | false): void {
    const channel = getDevChannel();
    if (!channel) return;

    const send = (): void => channel.send('seedcord:discord-endpoints', { port, ...subscriptionOf(answers) });
    send();
    answers.webhookEvents?.source.onNewType(send);
}
