import { ApplicationWebhookEventType } from 'discord-api-types/v10';

import { WebhookEvents } from './WebhookEvents';

import type { WebhookEventName } from './WebhookEvents';

export const WEBHOOK_EVENT_TYPES: readonly (readonly [WebhookEventName, ApplicationWebhookEventType])[] =
    Object.entries(WebhookEvents).map(([key, name]) => [
        name,
        // safe because WebhookEvents.ts checks that its keys are keys of this enum
        ApplicationWebhookEventType[key as keyof typeof WebhookEvents]
    ]);

export const NAME_BY_TYPE: ReadonlyMap<string, WebhookEventName> = new Map(
    WEBHOOK_EVENT_TYPES.map(([name, type]) => [type, name])
);
