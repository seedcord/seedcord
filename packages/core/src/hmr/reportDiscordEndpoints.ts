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

// seedcord dev opens a tunnel only for a bot that Discord posts to
export function discordPostsTo(subscription: DiscordSubscription): boolean {
    return subscription.interactions || takesWebhookEvents(subscription);
}

// seedcord dev writes these on the dev app. They go out again after seedcord dev reloads a new webhook event handler
export function reportDiscordEndpoints(answers: DiscordAnswers, port: number | false): void {
    const channel = getDevChannel();
    if (!channel) return;

    const send = (): void => channel.send('seedcord:discord-endpoints', { port, ...subscriptionOf(answers) });
    send();
    answers.webhookEvents?.source.onGrow(send);
}
