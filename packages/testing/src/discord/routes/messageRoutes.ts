import { DiscordSnowflake, Snowflake } from '@sapphire/snowflake';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { ChannelType, MessageFlags, MessageType, RESTJSONErrorCodes } from 'discord-api-types/v10';

import { requireTextChannel } from '#src/discord/channelRules';
import { contentPermissions } from '#src/discord/contentRules';
import { sendPermission } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { messageBodies } from '#src/discord/schemas/message';
import { requestBody } from '#src/discord/spec/requestBody';
import { requireOpenThread } from '#src/discord/threadRules';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { ChannelState, MessageState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type {
    APIUser,
    RESTPostAPIChannelMessageJSONBody,
    RESTPostAPIChannelMessagesBulkDeleteJSONBody
} from 'discord-api-types/v10';

const BULK_DELETE_DAYS = 14;
const BULK_DELETE_AGE_MS = BULK_DELETE_DAYS * 24 * 60 * 60 * 1000;
const PAGE = { fallback: 50, max: 100 };
// Discord's docs only say "the past few minutes"
const NONCE_AGE_MS = 5 * 60 * 1000;

// https://docs.discord.com/developers/resources/message#message-object-message-types
const PERMANENT = new Set([
    MessageType.RecipientAdd,
    MessageType.RecipientRemove,
    MessageType.Call,
    MessageType.ChannelNameChange,
    MessageType.ChannelIconChange,
    MessageType.ThreadStarterMessage
]);

const bulkDelete = requestBody<RESTPostAPIChannelMessagesBulkDeleteJSONBody>(
    'POST /channels/{channel_id}/messages/bulk-delete'
);

export function messageRoutes(context: RouteContext): Route[] {
    const { world, messages } = context;
    const isOwn = ({ data }: MessageState): boolean => data.author.id === world.caller.user.id;

    return [
        route('GET', '/channels/:channel/messages', (request) => {
            const page = pageOf(context.history(request), request);
            return page.toReversed().map((message) => messages.view(message));
        }),
        route('POST', '/channels/:channel/messages', (request) => {
            const channel = world.channel(request.param('channel'));
            const body = request.parse(messageBodies(world.caller.user).create);
            const { files } = request;
            requireTextChannel(channel);
            // Discord only refuses this for the bot. a person can always message the bot
            if (channel.recipient && world.caller.isBot) requireReachable(world, channel.recipient);
            world.caller.requireInChannel(channel, ...contentPermissions(body, files), sendPermission(channel));
            requireOpenThread(world, channel, 'send');
            const repeated = repeatedBy(body, world.messagesIn(channel).filter(isOwn));
            return messages.view(repeated ?? messages.post({ channel, author: world.caller.user, body, files }));
        }),
        route('POST', '/channels/:channel/messages/bulk-delete', (request) => {
            const { messages: ids } = request.parse(bulkDelete);
            const channel = context.channel(request, 'ManageMessages', 'ReadMessageHistory');
            requireOpenThread(world, channel, 'delete');
            requireRecent(ids);
            const wanted = world.messagesIn(channel).filter(({ data }) => ids.includes(data.id));
            // Discord skips the ones that it can't delete
            messages.removeMany(
                channel,
                wanted.filter(({ data }) => !PERMANENT.has(data.type))
            );
        }),

        route('GET', '/channels/:channel/messages/:message', (request) => messages.view(context.message(request))),
        route('PATCH', '/channels/:channel/messages/:message', (request) => {
            const message = context.messageTo('edit', request);
            if (!isOwn(message)) {
                requireOnlyFlags(request);
                context.channel(request, 'ManageMessages');
            }
            return messages.view(messages.edit(message, request.body, request.files));
        }),
        route('DELETE', '/channels/:channel/messages/:message', (request) => {
            const channel = context.channel(request);
            const message = world.message(channel, request.param('message'));
            if (!isOwn(message)) world.caller.requireInChannel(channel, 'ManageMessages');
            requireOpenThread(world, channel, 'delete');
            if (PERMANENT.has(message.data.type)) {
                const code = RESTJSONErrorCodes.CannotExecuteActionOnSystemMessage;
                throw new Refusal(HttpStatus.Forbidden, code, 'Cannot execute action on a system message');
            }
            messages.remove(message);
        }),
        route('POST', '/channels/:channel/messages/:message/crosspost', (request) => {
            const channel = context.channel(request, 'SendMessages');
            const message = context.message(request);
            if (!isOwn(message)) world.caller.requireInChannel(channel, 'ManageMessages');
            requirePublishable(channel, message);
            message.data.flags = (message.data.flags ?? 0) | MessageFlags.Crossposted;
            messages.changed(message);
            return messages.view(message);
        })
    ];
}

function repeatedBy(
    { nonce, enforce_nonce: isUnique }: RESTPostAPIChannelMessageJSONBody,
    sent: readonly MessageState[]
): MessageState | undefined {
    if (!isUnique || !nonce) return undefined;
    const oldest = Date.now() - NONCE_AGE_MS;
    return sent.findLast(({ data }) => data.nonce === nonce && Date.parse(data.timestamp) >= oldest);
}

// the oldest message has to come first, otherwise slice() will pick the wrong ones
function pageOf(all: readonly MessageState[], request: ApiRequest): readonly MessageState[] {
    const limit = request.limit(PAGE);
    const isNewerThan =
        (id: string) =>
        ({ data }: MessageState) =>
            Snowflake.compare(data.id, id) > 0;
    const [before, after, around] = ['before', 'after', 'around'].map((name) => request.queryParam(name));
    if (around) {
        const newer = all.filter(isNewerThan(around)).slice(0, Math.floor(limit / 2));
        const rest = all.filter((message) => !isNewerThan(around)(message));
        return [...rest.slice(-Math.ceil(limit / 2)), ...newer];
    }
    if (after) return all.filter(isNewerThan(after)).slice(0, limit);
    const older = before ? all.filter(({ data }) => Snowflake.compare(data.id, before) < 0) : all;
    return older.slice(-limit);
}

// discord.js sends tts with every edit
function requireOnlyFlags({ body, files }: ApiRequest): void {
    const changes = Object.keys(body ?? {}).filter((key) => key !== 'flags' && key !== 'tts');
    if (changes.length === 0 && files.length === 0) return;
    const code = RESTJSONErrorCodes.CannotEditMessageAuthoredByAnotherUser;
    throw new Refusal(HttpStatus.Forbidden, code, 'Cannot edit a message authored by another user', {
        hint: "In someone else's message, only the flags can change."
    });
}

function requirePublishable({ type }: ChannelState, { data }: MessageState): void {
    if (type !== ChannelType.GuildAnnouncement) {
        throw Refusal.missingAccess('Discord only publishes messages from an announcement channel.');
    }
    if (((data.flags ?? 0) & MessageFlags.Crossposted) === 0) return;
    const code = RESTJSONErrorCodes.ThisMessageWasAlreadyCrossposted;
    throw new Refusal(HttpStatus.BadRequest, code, 'This message has already been crossposted.');
}

function requireReachable(world: World, { id, bot }: APIUser): void {
    if (bot || world.closedDms.has(id)) throw Refusal.closedDm();
    if (!world.sharesServer(id) && !world.installs.has(id)) throw Refusal.noMutualGuilds();
}

function requireRecent(ids: readonly string[]): void {
    const oldest = Date.now() - BULK_DELETE_AGE_MS;
    if (ids.every((id) => DiscordSnowflake.timestampFrom(id) >= oldest)) return;
    throw new Refusal(
        HttpStatus.BadRequest,
        RESTJSONErrorCodes.OneOfTheMessagesProvidedWasTooOldForBulkDelete,
        'You can only bulk delete messages that are under 14 days old.'
    );
}
