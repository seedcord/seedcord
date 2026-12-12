import { ApplicationWebhookEventType } from 'discord-api-types/v10';

import { WebhookEvents } from './WebhookEvents';

import type { WebhookEventName } from './WebhookEvents';

export const WEBHOOK_EVENT_TYPES: readonly (readonly [WebhookEventName, ApplicationWebhookEventType])[] =
    Object.entries(WebhookEvents).map(([key, name]) => [
        name,
        // every key is a member because a string enum doesn't add reverse keys. a member that Discord's enum lacks doesn't compile
        ApplicationWebhookEventType[key as keyof typeof WebhookEvents]
    ]);

export const NAME_BY_TYPE: ReadonlyMap<string, WebhookEventName> = new Map(
    WEBHOOK_EVENT_TYPES.map(([name, type]) => [type, name])
);
