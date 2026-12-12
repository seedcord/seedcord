import { WebhookEvents } from '@seedcord/core';

import type { Payloads } from './interaction/Payloads';
import type { MiddlewareKind, WebhookEventName } from '@seedcord/core';
import type { ClientEvents, Events, ModalSubmitInteraction } from 'discord.js';
import type { ExcludeStrict, ValueOf } from 'type-fest';

export type ValidInteractionTypes = ValueOf<Payloads>;

export type ValidNonInteractionKeys = ExcludeStrict<keyof ClientEvents, `${Events.InteractionCreate}`>;

// only the two application events come from webhooks because the gateway sends entitlements too
const GATEWAY_WEBHOOK_EVENTS = [
    WebhookEvents.ApplicationAuthorized,
    WebhookEvents.ApplicationDeauthorized
] as const satisfies readonly WebhookEventName[];

export type GatewayWebhookEventName = `${(typeof GATEWAY_WEBHOOK_EVENTS)[number]}`;

/**
 * Every event name that a gateway event handler or event middleware can take. That's each discord.js event
 * plus the webhook events `applicationAuthorized` and `applicationDeauthorized`. It doesn't
 * include `interactionCreate` because interaction handlers already take every interaction.
 */
export type GatewayEventName = ValidNonInteractionKeys | GatewayWebhookEventName;

const WEBHOOK_NAMES: ReadonlySet<GatewayEventName> = new Set(GATEWAY_WEBHOOK_EVENTS);

export function isWebhookEvent(name: GatewayEventName): name is GatewayWebhookEventName {
    return WEBHOOK_NAMES.has(name);
}

export type ValidEventTypes = ValidInteractionTypes | ClientEvents[ValidNonInteractionKeys];

export type Repliables = Payloads[MiddlewareKind];

export type NonModalInteraction = ExcludeStrict<Repliables, ModalSubmitInteraction>;
