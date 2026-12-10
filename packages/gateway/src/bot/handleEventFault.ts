import { reportEventFault } from '@seedcord/core/internal';

import { deriveEventActor } from '#miscellaneous/deriveEventActor';

import type { ValidNonInteractionKeys } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';
import type { EventFault } from '@seedcord/core/internal';
import type { ClientEvents } from 'discord.js';

// a generic event doesn't have a reply target
export function handleEventFault(
    caught: unknown,
    fault: EventFault<Pick<ClientEvents, ValidNonInteractionKeys>>,
    core: Core
): void {
    reportEventFault(caught, core, fault, () => {
        const { channelId, guild, user } = deriveEventActor(fault.args);
        return { channelId, guild, user, userId: user?.id ?? null, guildId: guild?.id ?? null };
    });
}
