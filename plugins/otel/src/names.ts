import { ATTR_ERROR_TYPE } from '@opentelemetry/semantic-conventions';

/** The instrumentation scope name for everything the plugin records. */
export const SCOPE = '@seedcord/plugin-otel';

/**
 * Every attribute name the plugin writes. A typo in an attribute name compiles because otel takes
 * names as plain strings, and a name that ships twice under two spellings splits a dashboard.
 * otel's own names come from `@opentelemetry/semantic-conventions`, and everything seedcord or
 * Discord-specific keeps the `seedcord.*` and `discord.*` prefixes.
 */
export const ATTR = {
    /** Joins a span to every other span and record from the same dispatch. */
    dispatchId: 'seedcord.dispatch.id',
    route: 'seedcord.route',
    phase: 'seedcord.phase',
    handler: 'seedcord.handler',
    fallback: 'seedcord.fallback',
    outcome: 'seedcord.outcome',
    origin: 'seedcord.origin',
    responseMethod: 'seedcord.response.method',
    interactionKind: 'discord.interaction.kind',
    eventName: 'discord.event.name',
    userId: 'discord.user.id',
    guildId: 'discord.guild.id',
    logChannel: 'seedcord.channel',
    shard: 'seedcord.gateway.shard',
    errorType: ATTR_ERROR_TYPE
} as const;

/** Every metric name the plugin reports. */
export const METRIC = {
    restRequests: 'seedcord.rest.requests',
    restRateLimited: 'seedcord.rest.rate_limited',
    dispatchDuration: 'seedcord.dispatch.duration',
    dispatchQueued: 'seedcord.dispatch.queued',
    dispatchInFlight: 'seedcord.dispatch.in_flight',
    interactionsReceived: 'seedcord.interactions.received',
    responseDuration: 'seedcord.response.duration',
    faults: 'seedcord.faults',
    eventDuration: 'seedcord.event.duration',
    eventHandlers: 'seedcord.event.handlers',
    gatewayWsPing: 'seedcord.gateway.ws.ping',
    gatewayStatus: 'seedcord.gateway.status'
} as const;
