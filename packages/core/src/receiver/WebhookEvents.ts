import type {
    APIEntitlement,
    APIWebhookEventApplicationAuthorizedData,
    APIWebhookEventApplicationDeauthorizedData
} from 'discord-api-types/v10';

/**
 * Names for the webhook events that Discord POSTs to your bot's Event Webhooks URL. Pass them to
 * `@RegisterEvent`. A gateway bot gets entitlements over its websocket, so on gateway only the two
 * `Application` events come from here.
 *
 * @example
 * ```ts
 * \@RegisterEvent([WebhookEvents.ApplicationAuthorized])
 * class Installs extends EventHandler<WebhookEvents.ApplicationAuthorized> {
 *     async execute() {
 *         const [data, sentAt] = this.event;
 *         this.logger.info(`${data.user.username} installed the app at ${sentAt.toISOString()}`);
 *     }
 * }
 * ```
 */
export enum WebhookEvents {
    ApplicationAuthorized = 'applicationAuthorized',
    ApplicationDeauthorized = 'applicationDeauthorized',
    EntitlementCreate = 'entitlementCreate',
    EntitlementUpdate = 'entitlementUpdate',
    EntitlementDelete = 'entitlementDelete'
}

/** Pass it as the generic on `EventHandler` to type `this.event`. */
export type WebhookEventName = `${WebhookEvents}`;

interface WebhookEventData {
    [WebhookEvents.ApplicationAuthorized]: APIWebhookEventApplicationAuthorizedData;
    [WebhookEvents.ApplicationDeauthorized]: APIWebhookEventApplicationDeauthorizedData;
    [WebhookEvents.EntitlementCreate]: APIEntitlement;
    [WebhookEvents.EntitlementUpdate]: APIEntitlement;
    [WebhookEvents.EntitlementDelete]: APIEntitlement;
}

/**
 * What a webhook event handler gets as `this.event`: the event's data from Discord, and the time
 * Discord sent it. That time matters because Discord doesn't deliver events in order, so a deauthorize
 * can arrive before the authorize it undoes. Compare their `sentAt` values to find which one came first.
 */
export type WebhookEventPayloads = {
    // keyed by the string value so a plain 'applicationAuthorized' and the enum member both index it
    [Name in keyof WebhookEventData as `${Name}`]: [data: WebhookEventData[Name], sentAt: Date];
};
