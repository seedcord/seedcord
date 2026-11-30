import { Collection } from 'discord.js';

import type { GatewayLens } from './GatewayLens';
import type { InteractionReader } from '@seedcord/core/internal';

const EMPTY = new Collection<string, never>();

// every method is a property access because discord.js already resolved the interaction
export const gatewayReader: InteractionReader<GatewayLens> = {
    user: (event) => event.user,
    options: (event) => event.options,
    focused: (event) => {
        const { name, value } = event.options.getFocused(true);
        return { name, value };
    },
    customId: (event) => event.customId,
    values: (event) => event.values,
    selected: (event) => ({
        users: 'users' in event ? event.users : EMPTY,
        members: 'members' in event ? event.members : EMPTY,
        roles: 'roles' in event ? event.roles : EMPTY,
        channels: 'channels' in event ? event.channels : EMPTY
    }),
    fields: (event) => event.fields,
    fromMessage: (event) => event.isFromMessage(),
    userTarget: (event) => event.targetUser,
    memberTarget: (event) => event.targetMember,
    messageTarget: (event) => event.targetMessage,
    pageContext: (interaction, core) => ({ interaction, user: interaction.user, guild: interaction.guild, core })
};
