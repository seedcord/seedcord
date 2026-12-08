import { ATTR_ERROR_TYPE } from '@opentelemetry/semantic-conventions';

export const SCOPE = '@seedcord/plugin-otel';

export const ATTR = {
    dispatchId: 'seedcord.dispatch.id',
    route: 'seedcord.route',
    // a bucket route like /channels/:id, kept apart from a dispatch's route id
    restRoute: 'discord.rest.route',
    phase: 'seedcord.phase',
    handler: 'seedcord.handler',
    fallback: 'seedcord.fallback',
    outcome: 'seedcord.outcome',
    origin: 'seedcord.origin',
    responseMethod: 'seedcord.response.method',
    logChannel: 'seedcord.log.channel',
    interactionKind: 'discord.interaction.kind',
    eventName: 'discord.event.name',
    userId: 'discord.user.id',
    guildId: 'discord.guild.id',
    shard: 'discord.gateway.shard',
    // semantic-conventions exports url.template only from its incubating entry. that entry breaks in minors
    urlTemplate: 'url.template',
    serviceInstanceId: 'service.instance.id',
    errorType: ATTR_ERROR_TYPE
} as const;

// otel's default buckets run 0 to 10000 for milliseconds. these are its semantic conventions' buckets for
// HTTP durations in seconds
// eslint-disable-next-line no-magic-numbers -- bucket boundaries copied from the otel spec
export const SECONDS_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10];

export const METRIC = {
    dispatchDuration: 'seedcord.dispatch.duration',
    dispatchQueued: 'seedcord.dispatch.queued',
    dispatchInFlight: 'seedcord.dispatch.in_flight',
    interactionsReceived: 'seedcord.interactions.received',
    responseDuration: 'seedcord.response.duration',
    eventDuration: 'seedcord.event.duration',
    eventHandlers: 'seedcord.event.handlers',
    faults: 'seedcord.faults',
    restRequests: 'seedcord.rest.requests',
    restRateLimited: 'seedcord.rest.rate_limited',
    gatewayPing: 'discord.gateway.ping',
    gatewayStatus: 'discord.gateway.status'
} as const;
