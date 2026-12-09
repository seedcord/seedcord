import { isPlainObject } from '@seedcord/utils/internal';
import { ApplicationWebhookType } from 'discord-api-types/v10';

interface WebhookBody {
    readonly type: number;
    readonly event?: { readonly type: string; readonly timestamp: string; readonly data?: unknown };
}

// discord-api-types marks event and data as required. A ping has neither
export function isWebhookBody(payload: unknown): payload is WebhookBody {
    if (!isPlainObject(payload) || payload.version !== 1 || typeof payload.application_id !== 'string') return false;
    if (payload.type === ApplicationWebhookType.Ping) return true;
    const { event } = payload;
    return (
        payload.type === ApplicationWebhookType.Event &&
        isPlainObject(event) &&
        typeof event.type === 'string' &&
        typeof event.timestamp === 'string'
    );
}
