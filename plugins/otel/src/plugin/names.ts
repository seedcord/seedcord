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
    kvOperation: 'seedcord.kv.operation',
    kvCollection: 'seedcord.kv.collection',
    workPlugin: 'seedcord.work.plugin',
    workName: 'seedcord.work.name',
    // the prefix for a work's own attributes, like seedcord.work.key
    work: 'seedcord.work',
    // semantic-conventions exports url.template only from its incubating entry. that entry breaks in minors
    urlTemplate: 'url.template',
    serviceInstanceId: 'service.instance.id',
    errorType: ATTR_ERROR_TYPE
} as const;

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
    restDuration: 'seedcord.rest.duration',
    kvDuration: 'seedcord.kv.duration',
    workDuration: 'seedcord.work.duration',
    restRateLimited: 'seedcord.rest.rate_limited',
    gatewayPing: 'discord.gateway.ping',
    gatewayStatus: 'discord.gateway.status'
} as const;
