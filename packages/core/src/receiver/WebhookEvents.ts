import type {
    APIEntitlement,
    APIWebhookEventApplicationAuthorizedData,
    APIWebhookEventApplicationDeauthorizedData,
    ApplicationWebhookEventType
} from 'discord-api-types/v10';
import type { ValueOf } from 'type-fest';

/**
 * Names for the webhook events that Discord POSTs to your bot's Event Webhooks URL. Pass them to
 * `@RegisterEvent`. A gateway bot gets entitlements over its websocket, so on gateway only the two
 * `Application` events come from here.
 *
 * @example
 * ```ts
 * \@RegisterEvent([WebhookEvents.ApplicationAuthorized])
 * class Installs extends EventHandler<typeof WebhookEvents.ApplicationAuthorized> {
 *     async execute() {
 *         const [data, sentAt] = this.event;
 *         this.logger.info(`${data.user.username} installed the app at ${sentAt.toISOString()}`);
 *     }
 * }
 * ```
 */
export const WebhookEvents = {
    ApplicationAuthorized: 'applicationAuthorized',
    ApplicationDeauthorized: 'applicationDeauthorized',
    EntitlementCreate: 'entitlementCreate',
    EntitlementUpdate: 'entitlementUpdate',
    EntitlementDelete: 'entitlementDelete'
} as const satisfies Partial<Record<keyof typeof ApplicationWebhookEventType, string>>;

/** Pass it as the generic on `EventHandler` to type `this.event`. */
export type WebhookEventName = ValueOf<typeof WebhookEvents>;

/**
 * What a webhook event handler gets as `this.event`: the event's data from Discord, and the time
 * Discord sent it. That time matters because Discord doesn't deliver events in order, so a deauthorize
 * can arrive before the authorize it undoes. Compare their `sentAt` values to find which one came first.
 */
export interface WebhookEventPayloads {
    [WebhookEvents.ApplicationAuthorized]: [data: APIWebhookEventApplicationAuthorizedData, sentAt: Date];
    [WebhookEvents.ApplicationDeauthorized]: [data: APIWebhookEventApplicationDeauthorizedData, sentAt: Date];
    [WebhookEvents.EntitlementCreate]: [data: APIEntitlement, sentAt: Date];
    [WebhookEvents.EntitlementUpdate]: [data: APIEntitlement, sentAt: Date];
    [WebhookEvents.EntitlementDelete]: [data: APIEntitlement, sentAt: Date];
}
