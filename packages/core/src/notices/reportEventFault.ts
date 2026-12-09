import { FaultBoundary } from './FaultBoundary';

import type { CoreBase } from '#interfaces/CoreBase';
import type { EventFault } from '#src/dispatch/EventDispatcher';
import type { HandlerLens } from '#src/handlers/HandlerLens';
import type { FaultDetails } from './FaultBoundary';

// each transport reads these from its own payload. On an entitlement, Discord sends only the user and guild ids
export interface EventActors {
    readonly userId: string | null;
    readonly guildId: string | null;
    readonly channelId: string | null;
    readonly user: { readonly id: string; readonly username: string } | null;
    readonly guild: { readonly id: string; readonly name: string } | null;
}

function eventFaultReport(
    { name, handlerName: handler, args }: EventFault<HandlerLens['events']>,
    { userId, guildId, channelId, user, guild }: EventActors
): FaultDetails {
    return {
        origin: `event:${name}:${handler}`,
        source: { kind: 'event', eventName: name, handler, userId, guildId, channelId, raw: args },
        ...faultActors(guild, user),
        metadata: { eventName: name, handler, args }
    };
}

// copied field by field because the bus payload can't hold a discord.js object
export function faultActors(
    guild: EventActors['guild'] | undefined,
    user: EventActors['user'] | undefined
): Pick<FaultDetails, 'guild' | 'user'> {
    return {
        guild: guild ? { id: guild.id, name: guild.name } : undefined,
        user: user ? { id: user.id, username: user.username } : undefined
    };
}

export function reportEventFault(
    caught: unknown,
    core: CoreBase,
    fault: EventFault<HandlerLens['events']>,
    actorsOf: () => EventActors
): void {
    const ignoredCodes = core.config.errors?.ignoreEventApiCodes;
    new FaultBoundary(core, ignoredCodes, fault.dispatch, () => eventFaultReport(fault, actorsOf())).report(caught);
}
