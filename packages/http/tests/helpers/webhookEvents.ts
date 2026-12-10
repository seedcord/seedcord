import { ApplicationWebhookType } from 'discord-api-types/v10';

import type { APIUser, ApplicationWebhookEventType } from 'discord-api-types/v10';

export const WEBHOOK_USER: APIUser = {
    id: '80351110224678912',
    username: 'nelly',
    discriminator: '0',
    global_name: null,
    avatar: null
};

export const WEBHOOK_PING = JSON.stringify({ version: 1, application_id: '1', type: ApplicationWebhookType.Ping });

// discord sends the timestamp with microseconds and without a zone
export function webhookEvent(type: ApplicationWebhookEventType, data: object, timestamp: string): string {
    return JSON.stringify({
        version: 1,
        application_id: '1',
        type: ApplicationWebhookType.Event,
        event: { type, timestamp, data }
    });
}
