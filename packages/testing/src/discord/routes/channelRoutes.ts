import { ChannelType, GatewayDispatchEvents, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { partition } from 'es-toolkit/array/partition';
import { omit } from 'es-toolkit/object/omit';
import { pick } from 'es-toolkit/object/pick';

import { channelName } from '#src/discord/channelName';
import { requireChannelLimits, requirePlace, requireTypeChange } from '#src/discord/channelRules';
import {
    requireChangedOverwrites,
    requireNewOverwrites,
    requireOverwriteTarget,
    setOverwrites
} from '#src/discord/overwrites';
import { isThread, sendPermission } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { requestBody } from '#src/discord/spec/requestBody';
import { trimmedName } from '#src/discord/spec/trimmed';
import { toTag } from '#src/discord/toTag';

import { Created, route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { ChannelSettings, ChannelState, GuildState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type {
    RESTAPIChannelPatchOverwrite,
    RESTPatchAPIChannelJSONBody,
    RESTPutAPIChannelPermissionJSONBody
} from 'discord-api-types/v10';
import type { Except } from 'type-fest';

// built from the PATCH type because RESTPostAPIGuildChannelJSONBody only has a topic on some of its members
type NewChannelBody = Except<RESTPatchAPIChannelJSONBody, 'name' | 'type'> & {
    name: string;
    type?: ChannelType | null;
};

export type ChannelData = ChannelSettings &
    Pick<NewChannelBody, 'topic' | 'nsfw' | 'position' | 'bitrate' | 'flags' | 'rate_limit_per_user' | 'user_limit'>;

const MAX_CHANNELS = 500;

const BLANK_NAME = 'CHANNEL_NAME_INVALID';

export const createChannel = trimmedName(requestBody<NewChannelBody>('CreateGuildChannelRequest'), BLANK_NAME);
const changeChannel = trimmedName(
    requestBody<RESTPatchAPIChannelJSONBody>('UpdateGuildChannelRequestPartial'),
    BLANK_NAME
);
const changeThread = trimmedName(requestBody<RESTPatchAPIChannelJSONBody>('UpdateThreadRequestPartial'));
const overwriteBody = requestBody<RESTPutAPIChannelPermissionJSONBody>(
    'PUT /channels/{channel_id}/permissions/{overwrite_id}'
);

export function channelRoutes(context: RouteContext): Route[] {
    const { world, threads } = context;
    const otherOverwrites = (channel: ChannelState, request: ApiRequest): ChannelState['permission_overwrites'] =>
        channel.permission_overwrites.filter(({ id }) => id !== request.param('target'));

    return [
        route('GET', '/guilds/:guild/channels', (request) =>
            world
                .channelsOf(context.guild(request))
                .filter((channel) => !isThread(channel) && world.caller.canSee(channel))
                .map((channel) => world.show(channel))
        ),
        route('POST', '/guilds/:guild/channels', (request) => {
            const guild = context.guild(request, 'ManageChannels');
            const { name, type, ...body } = request.parse(createChannel);
            const fields = channelFields(body);
            const newType = type ?? ChannelType.GuildText;
            requireChannelLimits(newType, body);
            requireRoomForChannel(world, guild);
            requireNewOverwrites(world, guild, fields.permission_overwrites ?? []);
            requirePlace(world, guild, { type: newType, parent_id: fields.parent_id });
            // with an empty list, Discord still copies the category's overwrites
            const own = body.permission_overwrites?.length ? fields : omit(fields, ['permission_overwrites']);
            const channel = world.addChannel(guild, name, newType, own);
            world.gatewayChannels.emit(GatewayDispatchEvents.ChannelCreate, channel);
            return new Created(world.show(channel));
        }),

        route('GET', '/channels/:channel', (request) => world.show(context.channel(request))),
        route('PATCH', '/channels/:channel', (request) => {
            const channel = context.channel(request);
            if (channel.thread) {
                threads.change(channel, channel.thread, request.parse(changeThread));
                return world.show(channel);
            }
            const guild = requireManaged(world, channel);
            const body = request.parse(changeChannel);
            const changes = changesIn(body);
            const { permission_overwrites: overwrites, parent_id: parentId } = changes;
            const type = body.type ?? channel.type;
            requireTypeChange(channel, type);
            requireChannelLimits(type, body);
            if (overwrites) requireChangedOverwrites(world, channel, overwrites);
            const changesParent = parentId !== undefined && parentId !== channel.parent_id;
            if (changesParent) requirePlace(world, guild, { type, parent_id: parentId });
            Object.assign(channel, changes, { type, settings: { ...channel.settings, ...settingsIn(body) } });
            if (body.name) channel.name = channelName(type, body.name);
            world.gatewayChannels.emit(GatewayDispatchEvents.ChannelUpdate, channel);
            return world.show(channel);
        }),
        route('DELETE', '/channels/:channel', (request) => {
            const channel = context.channel(request);
            const guild = requireManaged(world, channel);
            const shown = world.show(channel);
            removeChannel(world, guild, channel);
            return shown;
        }),
        route('POST', '/channels/:channel/typing', (request) => {
            const channel = context.channel(request);
            const missing = world.caller.missingIn(channel, sendPermission(channel));
            // Discord sends 50001 here. for a message, it's 50013
            if (missing.length > 0) throw Refusal.missingAccess(world.caller.explainInChannel(channel, missing));
        }),

        route('PUT', '/channels/:channel/permissions/:target', (request) => {
            const channel = context.channel(request);
            const added = toOverwrite({ id: request.param('target'), ...request.parse(overwriteBody) });
            requireChangedOverwrites(world, channel, [added]);
            requireOverwriteTarget(world, channel, added);
            setOverwrites(world, channel, [...otherOverwrites(channel, request), added]);
        }),
        route('DELETE', '/channels/:channel/permissions/:target', (request) => {
            const channel = context.channel(request, 'ManageRoles');
            setOverwrites(world, channel, otherOverwrites(channel, request));
        })
    ];
}

function requireRoomForChannel(world: World, guild: GuildState): void {
    const channels = world.channelsOf(guild).filter((channel) => !isThread(channel));
    if (channels.length < MAX_CHANNELS) return;
    const code = RESTJSONErrorCodes.MaximumNumberOfGuildChannelsReached;
    throw Refusal.tooMany(code, 'server channels', MAX_CHANNELS);
}

function requireManaged(world: World, channel: ChannelState): GuildState {
    const guild = world.requireGuildOf(channel);
    world.caller.requireInChannel(channel, isThread(channel) ? 'ManageThreads' : 'ManageChannels');
    return guild;
}

// deleting a channel deletes its threads. deleting a category leaves its channels in the server
function removeChannel(world: World, guild: GuildState, channel: ChannelState): void {
    for (const [userId, channelId] of guild.voice) {
        if (channelId === channel.id) world.moveVoice(guild, world.member(guild, userId), null);
    }
    if (guild.systemChannelId === channel.id) guild.systemChannelId = null;
    const inChannel = world.channelsOf(guild).filter(({ parent_id: parentId }) => parentId === channel.id);
    const [threads, children] = partition(inChannel, isThread);
    const { ThreadDelete, ChannelDelete, ChannelUpdate } = GatewayDispatchEvents;
    for (const child of children) {
        child.parent_id = null;
        world.gatewayChannels.emit(ChannelUpdate, child);
    }
    const deleted = new Set([channel, ...threads].map(({ id }) => id));
    for (const id of deleted) world.channels.delete(id);
    // Discord doesn't send an event for these
    for (const { code, channelId } of world.invites.values()) if (deleted.has(channelId)) world.invites.delete(code);
    for (const { id, channel_id: channelId } of world.webhooks.values()) {
        if (deleted.has(channelId)) world.webhooks.delete(id);
    }
    for (const { data } of world.messages.values()) {
        if (deleted.has(data.channel_id)) world.messages.delete(data.id);
    }
    if (isThread(channel)) world.emit(ThreadDelete, world.show(channel));
    else world.gatewayChannels.emit(ChannelDelete, channel);
}

export function channelFields(body: Except<NewChannelBody, 'name' | 'type'>): Partial<ChannelState> {
    return { ...changesIn(body), settings: settingsIn(body) };
}

function changesIn(body: Except<NewChannelBody, 'name' | 'type'>): Partial<ChannelState> {
    const { topic, nsfw, position, bitrate, flags, permission_overwrites: overwrites } = body;
    const { parent_id: parentId, rate_limit_per_user: slowmode, user_limit: userLimit, available_tags: tags } = body;
    return {
        ...(tags && { available_tags: tags.map(toTag) }),
        ...(typeof nsfw === 'boolean' && { nsfw }),
        ...(typeof position === 'number' && { position }),
        ...(typeof bitrate === 'number' && { bitrate }),
        ...(typeof flags === 'number' && { flags }),
        ...(typeof slowmode === 'number' && { rate_limit_per_user: slowmode }),
        ...(typeof userLimit === 'number' && { user_limit: userLimit }),
        ...(overwrites && { permission_overwrites: overwrites.map(toOverwrite) }),
        ...(topic !== undefined && { topic }),
        ...(parentId !== undefined && { parent_id: parentId })
    };
}

// a bot can leave one of the two fields out, although the type has both
const NO_EMOJI = { emoji_id: null, emoji_name: null };

function settingsIn(body: ChannelSettings): ChannelSettings {
    const { default_reaction_emoji: emoji } = body;
    const shown = emoji && { ...NO_EMOJI, ...emoji };
    return {
        ...pick(body, [
            'default_auto_archive_duration',
            'default_forum_layout',
            'default_sort_order',
            'default_thread_rate_limit_per_user',
            'rtc_region',
            'video_quality_mode'
        ]),
        ...(shown !== undefined && { default_reaction_emoji: shown })
    };
}

function toOverwrite({
    id,
    type,
    allow,
    deny
}: RESTAPIChannelPatchOverwrite): ChannelState['permission_overwrites'][number] {
    return { id, type, allow: String(allow ?? 0), deny: String(deny ?? 0) };
}
