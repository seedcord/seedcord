import type { World } from './World';
import type { APIApplication, RESTPatchCurrentApplicationJSONBody } from 'discord-api-types/v10';
import type { Except } from 'type-fest';

// the fake only stores these and returns them
export const APPLICATION_SETTINGS = [
    'custom_install_url',
    'description',
    'install_params',
    'integration_types_config',
    'role_connections_verification_url',
    'tags'
] as const;

export type ApplicationSettings = Pick<RESTPatchCurrentApplicationJSONBody, (typeof APPLICATION_SETTINGS)[number]>;

type FixedFields = Except<APIApplication, keyof ApplicationSettings | 'summary' | 'verify_key'>;

export function applicationPayload(world: World): FixedFields & ApplicationSettings {
    return {
        id: world.applicationId,
        name: world.bot.username,
        icon: null,
        description: '',
        bot_public: true,
        bot_require_code_grant: false,
        flags: 0,
        flags_new: '0',
        approximate_guild_count: world.botGuilds().length,
        bot: world.bot,
        owner: world.appOwner,
        team: null,
        ...world.applicationSettings
    };
}
