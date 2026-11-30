import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { HttpSlashOptions } from '#inputs/HttpSlashOptions';
import { ModalFields } from '#inputs/ModalFields';
import { pick } from '#inputs/pick';

import { interactionUser } from './interactionUser';

import type { HttpLens } from './HttpLens';
import type { InteractionReader } from '@seedcord/core/internal';
import type { APIInteractionDataResolved } from 'discord-api-types/v10';

function valuesOf(data: { values?: string[] }): string[] {
    return data.values ?? [];
}

export const httpReader: InteractionReader<HttpLens> = {
    user: interactionUser,
    options: (event) => new HttpSlashOptions(event.data),
    focused: (event) => {
        const focused = new HttpSlashOptions(event.data).getFocused();
        if (!focused) throw new SeedcordError(SeedcordErrorCode.AutocompleteNoFocusedOption);
        return focused;
    },
    customId: (event) => event.data.custom_id,
    values: (event) => valuesOf(event.data),
    selected: ({ data }) => {
        const values = valuesOf(data);
        // discord sends resolved only for a user, role, channel, or mentionable menu with a pick in it
        const resolved: Partial<APIInteractionDataResolved> = ('resolved' in data ? data.resolved : undefined) ?? {};
        return {
            users: pick(values, resolved.users),
            members: pick(values, resolved.members),
            roles: pick(values, resolved.roles),
            channels: pick(values, resolved.channels)
        };
    },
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
