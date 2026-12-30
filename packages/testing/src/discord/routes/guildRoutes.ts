import { GatewayDispatchEvents, Locale } from 'discord-api-types/v10';

import { guildCounts, guildPayload } from '#src/discord/payloads';
import { requestBody } from '#src/discord/spec/requestBody';
import { trimmedName } from '#src/discord/spec/trimmed';

import { route } from './Route';

import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { RESTPatchAPIGuildJSONBody } from 'discord-api-types/v10';

const changeGuild = trimmedName(requestBody<RESTPatchAPIGuildJSONBody>('GuildPatchRequestPartial'));

// a server in the fake doesn't have these
const UNSUPPORTED = ['banner', 'discovery_splash', 'features', 'icon', 'owner_id', 'region', 'splash'] as const;

export function guildRoutes(context: RouteContext): Route[] {
    const { world } = context;
    return [
        route('GET', '/guilds/:guild', (request) => {
            const guild = context.guild(request);
            const hasCounts = request.queryParam('with_counts') === 'true';
            return { ...guildPayload(world, guild), ...(hasCounts && guildCounts(guild)) };
        }),
        route('PATCH', '/guilds/:guild', (request) => {
            const guild = context.guild(request, 'ManageGuild');
            const body = request.parse(changeGuild);
            const unsupported = UNSUPPORTED.filter((field) => body[field] !== undefined);
            if (unsupported.length > 0) throw request.unanswerable(unsupported);
            const { name, preferred_locale: locale, system_channel_id: systemChannelId, ...others } = body;
            if (name !== undefined) guild.name = name;
            if (locale !== undefined) guild.locale = locale ?? Locale.EnglishUS;
            if (systemChannelId !== undefined) guild.systemChannelId = systemChannelId;
            guild.settings = { ...guild.settings, ...others };
            const changed = guildPayload(world, guild);
            world.emit(GatewayDispatchEvents.GuildUpdate, changed);
            return changed;
        })
    ];
}
