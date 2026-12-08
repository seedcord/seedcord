import { FaultBoundary } from '#src/notices/FaultBoundary';

import type { CoreBase } from '#interfaces/CoreBase';
import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { DispatchOrigin } from '#src/dispatch/DispatchOrigin';
import type { FaultDetails } from '#src/notices/FaultBoundary';
import type { WebhookEventName, WebhookEventPayloads } from './WebhookEvents';
import type { APIGuild, APIUser } from 'discord-api-types/v10';

interface WebhookActors extends DispatchOrigin {
    readonly user: APIUser | null;
    readonly guild: APIGuild | null;
}

// discord sends only the ids on an entitlement. The application events have the whole user. A guild install also has the whole guild
export function webhookActors(args: WebhookEventPayloads[WebhookEventName]): WebhookActors {
    const [data] = args;
    const place = { channelId: null, userLocale: null } as const;
    if (!('user' in data)) {
        return {
            ...place,
            user: null,
            guild: null,
            userId: data.user_id ?? null,
            guildId: data.guild_id ?? null,
            guildLocale: null
        };
    }
    const guild = 'guild' in data ? (data.guild ?? null) : null;
    return {
        ...place,
        user: data.user,
        guild,
        userId: data.user.id,
        guildId: guild?.id ?? null,
        guildLocale: guild?.preferred_locale ?? null
    };
}

export function webhookOrigin(args: WebhookEventPayloads[WebhookEventName]): DispatchOrigin {
    const { user: _user, guild: _guild, ...origin } = webhookActors(args);
    return origin;
}

interface WebhookFault {
    readonly name: WebhookEventName;
    readonly handlerName: string;
    readonly args: WebhookEventPayloads[WebhookEventName];
    readonly dispatch: DispatchContext;
}

function webhookFaultReport({ name, handlerName: handler, args }: WebhookFault): FaultDetails {
    const { user, guild, userId, guildId, channelId } = webhookActors(args);
    return {
        origin: `event:${name}:${handler}`,
        source: { kind: 'event', eventName: name, handler, userId, guildId, channelId, raw: args },
        guild: guild ? { id: guild.id, name: guild.name } : undefined,
        user: user ? { id: user.id, username: user.username } : undefined,
        metadata: { eventName: name, handler, args }
    };
}

export function reportWebhookFault(caught: unknown, core: CoreBase, fault: WebhookFault): void {
    const ignoredCodes = core.config.errors?.ignoreEventApiCodes;
    new FaultBoundary(core, ignoredCodes, fault.dispatch, () => webhookFaultReport(fault)).report(caught);
}
