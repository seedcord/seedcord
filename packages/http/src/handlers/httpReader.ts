import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { HttpSlashOptions } from '#inputs/HttpSlashOptions';
import { ModalFields } from '#inputs/ModalFields';
import { pick } from '#inputs/pick';

import { interactionUser } from './interactionUser';

import type { SlashLikeData } from '#src/dispatch/slashRouteOf';
import type { HttpLens } from './HttpLens';
import type { InteractionReader } from '@seedcord/core/internal';
import type { APIInteractionDataResolved } from 'discord-api-types/v10';

function valuesOf(data: { values?: string[] }): string[] {
    return data.values ?? [];
}

// a handler's getters read these several times for one interaction
function oncePerEvent<Event extends object, Result extends object>(
    build: (event: Event) => Result
): (event: Event) => Result {
    const built = new WeakMap<Event, Result>();
    return (event) => {
        const cached = built.get(event);
        if (cached) return cached;
        const result = build(event);
        built.set(event, result);
        return result;
    };
}

const slashOptions = oncePerEvent((event: { data: SlashLikeData }) => new HttpSlashOptions(event.data));

export const httpReader: InteractionReader<HttpLens> = {
    user: interactionUser,
    options: slashOptions,
    focused: (event) => {
        const focused = slashOptions(event).getFocused();
        if (!focused) throw new SeedcordError(SeedcordErrorCode.AutocompleteNoFocusedOption);
        return focused;
    },
    customId: (event) => event.data.custom_id,
    values: (event) => valuesOf(event.data),
    selected: oncePerEvent(({ data }) => {
        const values = valuesOf(data);
        // discord sends resolved only for a user, role, channel, or mentionable menu with a pick in it
        const resolved: Partial<APIInteractionDataResolved> = ('resolved' in data ? data.resolved : undefined) ?? {};
        return {
            users: pick(values, resolved.users),
            members: pick(values, resolved.members),
            roles: pick(values, resolved.roles),
            channels: pick(values, resolved.channels)
        };
    }),
    fields: (event) => new ModalFields(event.data),
    fromMessage: (event) => event.message !== undefined,
    // justified: discord resolves the target it delivered target_id for
    userTarget: (event) => event.data.resolved.users[event.data.target_id] as HttpLens['targets']['user'],
    memberTarget: (event) => event.data.resolved.members?.[event.data.target_id] ?? null,
    // justified: discord resolves the target it delivered target_id for
    messageTarget: (event) => event.data.resolved.messages[event.data.target_id] as HttpLens['targets']['message'],
    pageContext: (interaction, core) => ({
        interaction,
        user: interactionUser(interaction),
        guildId: interaction.guild_id ?? null,
        core
    })
};
