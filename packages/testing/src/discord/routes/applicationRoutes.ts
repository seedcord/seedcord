import { hasEnded } from '#src/discord/Entitlements';
import { requestBody } from '#src/discord/spec/requestBody';

import { pageById } from './pageById';
import { route } from './Route';

import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { RESTPutAPIApplicationRoleConnectionMetadataJSONBody } from 'discord-api-types/v10';

const MAX_CONCURRENCY = 1;
const SESSION_LIMIT = 1000;
const ENTITLEMENT_PAGE = { fallback: 100, max: 100 };

const ROLE_CONNECTION_RECORDS = '/applications/:app/role-connections/metadata';

const roleConnectionRecords = requestBody<RESTPutAPIApplicationRoleConnectionMetadataJSONBody>(
    'PUT /applications/{application_id}/role-connections/metadata'
);

export function applicationRoutes({ world, publicKey }: RouteContext): Route[] {
    let records: RESTPutAPIApplicationRoleConnectionMetadataJSONBody = [];
    const application = (): object => ({
        id: world.applicationId,
        name: world.bot.username,
        icon: null,
        description: '',
        verify_key: publicKey,
        bot_public: true,
        bot_require_code_grant: false,
        flags: 0,
        approximate_guild_count: world.botGuilds().length,
        bot: world.bot,
        owner: world.appOwner,
        team: null
    });

    return [
        route('GET', '/gateway/bot', () => ({
            url: 'wss://gateway.discord.gg',
            shards: 1,
            session_start_limit: {
                total: SESSION_LIMIT,
                remaining: SESSION_LIMIT,
                reset_after: 0,
                max_concurrency: MAX_CONCURRENCY
            }
        })),
        route('GET', '/applications/@me', application),
        route('GET', ROLE_CONNECTION_RECORDS, () => records),
        route('PUT', ROLE_CONNECTION_RECORDS, (request) => (records = request.parse(roleConnectionRecords))),
        route('GET', '/oauth2/applications/@me', application),
        route('GET', '/applications/:app/entitlements', (request) => {
            const user = request.queryParam('user_id');
            const guild = request.queryParam('guild_id');
            const skus = request.queryParam('sku_ids')?.split(',');
            const excludesEnded = request.queryParam('exclude_ended') === 'true';
            const excludesDeleted = request.queryParam('exclude_deleted') !== 'false';
            const items = world.entitlements.all.filter(
                (entitlement) =>
                    (user === null || entitlement.user_id === user) &&
                    (guild === null || entitlement.guild_id === guild) &&
                    skus?.includes(entitlement.sku_id) !== false &&
                    !(excludesEnded && hasEnded(entitlement)) &&
                    !(excludesDeleted && entitlement.deleted)
            );
            return pageById(request, { items, idOf: ({ id }) => id, size: ENTITLEMENT_PAGE, takesBefore: true });
        })
    ];
}
