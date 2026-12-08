import { FaultBoundary } from '@seedcord/core/internal';

import { deriveEventActor } from '#miscellaneous/deriveEventActor';
import { eventFaultReport } from '#miscellaneous/faultReports';

import type { Core } from '#interfaces/Core';
import type { EventFault } from '@seedcord/core/internal';

// a generic event doesn't have a reply target
export function handleEventFault(caught: unknown, fault: EventFault, core: Core): void {
    const { handlerName, args, dispatch } = fault;
    const boundary = new FaultBoundary(core, core.config.errors?.ignoreEventApiCodes, dispatch, () => {
        const { channelId, guild, user } = deriveEventActor(args);
        return eventFaultReport({ name: dispatch.route, handler: handlerName, args, channelId, guild, user });
    });
    boundary.report(caught);
}
