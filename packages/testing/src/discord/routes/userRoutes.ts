import { HttpStatus } from '@seedcord/utils/internal/http';
import { RESTJSONErrorCodes } from 'discord-api-types/v10';

import { guildCounts } from '#src/discord/payloads';
import { guildPermissions } from '#src/discord/permissions';
import { Refusal, UNKNOWN_USER_HINT } from '#src/discord/Refusal';
import { requestBody } from '#src/discord/spec/requestBody';

import { pageById } from './pageById';
import { route } from './Route';

import type { GuildState, MemberState } from '#src/discord/state';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type {
    RESTAPIPartialCurrentUserGuild,
    RESTPostAPICurrentUserCreateDMChannelJSONBody
} from 'discord-api-types/v10';

const GUILD_PAGE = { fallback: 200, max: 200 };

const createDm = requestBody<RESTPostAPICurrentUserCreateDMChannelJSONBody>('CreatePrivateChannelRequest');

export function userRoutes(context: RouteContext): Route[] {
    const { world, logins } = context;
    return [
        route('GET', '/users/@me', (request) => logins.grantFor(request, 'identify')?.user ?? world.caller.user),
        route('GET', '/users/@me/guilds', (request) => {
            const { id: userId } = logins.grantFor(request, 'guilds')?.user ?? world.caller.user;
            const items = world.guilds
                .values()
                .flatMap((guild) => {
                    const member = guild.members.get(userId);
                    return member ? [currentUserGuildPayload(guild, member)] : [];
                })
                .toArray();
            const page = pageById(request, { items, idOf: ({ id }) => id, size: GUILD_PAGE, takesBefore: true });
            if (request.queryParam('with_counts') !== 'true') return page;
            return page.map((shown) => ({ ...shown, ...guildCounts(world.guild(shown.id)) }));
        }),
        route('DELETE', '/users/@me/guilds/:guild', (request) => {
            const guild = context.guild(request);
            world.removeMember(guild, world.caller.member(guild));
        }),
        route('GET', '/users/:user', (request) => world.user(request.param('user'))),
        route('POST', '/users/@me/channels', (request) => {
            const user = world.users.get(request.parse(createDm).recipient_id);
            // Discord answers 400 here and 403 for a person with closed DMs
            if (user?.id === world.caller.user.id) throw Refusal.closedDm(HttpStatus.BadRequest);
            if (user) return world.show(world.dmWith(user));
            throw new Refusal(HttpStatus.BadRequest, RESTJSONErrorCodes.InvalidRecipients, 'Invalid Recipient(s)', {
                hint: UNKNOWN_USER_HINT
            });
        })
    ];
}

function currentUserGuildPayload(guild: GuildState, member: MemberState): RESTAPIPartialCurrentUserGuild {
    return {
        id: guild.id,
        name: guild.name,
        icon: null,
        banner: null,
        owner: guild.ownerId === member.user.id,
        permissions: String(guildPermissions(guild, member)),
        features: []
    };
}
