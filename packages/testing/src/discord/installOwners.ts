import { ApplicationIntegrationType } from 'discord-api-types/v10';

import type { ChannelState } from './state';
import type { World } from './World';
import type { APIAuthorizingIntegrationOwnersMap, APIUser } from 'discord-api-types/v10';

const { GuildInstall, UserInstall } = ApplicationIntegrationType;

// types has both kinds by default because a test can't read the bot's settings in the Developer Portal
export function installOwners(
    world: World,
    { id }: APIUser,
    channel: ChannelState,
    types: readonly ApplicationIntegrationType[] = [GuildInstall, UserInstall]
): APIAuthorizingIntegrationOwnersMap {
    return {
        // Discord sends 0 for a direct message with the bot
        ...(types.includes(GuildInstall) &&
            world.isServerInstall(channel, id) && { [GuildInstall]: channel.guild_id ?? '0' }),
        ...(types.includes(UserInstall) && world.installs.has(id) && { [UserInstall]: id })
    };
}
