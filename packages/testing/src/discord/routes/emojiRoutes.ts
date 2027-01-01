import { HttpStatus } from '@seedcord/utils/internal/http';
import { PermissionFlagsBits, RESTJSONErrorCodes } from 'discord-api-types/v10';
import { noop } from 'es-toolkit/function/noop';
import isAnimated from 'is-animated';

import { ACCEPTED_HINT, bytesIn, isAccepted } from '#src/discord/images';
import { emojiPayload } from '#src/discord/payloads';
import { hasAll, NO_PERMISSIONS } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { broken, reports } from '#src/discord/schemas/problems';
import { requestBody } from '#src/discord/spec/requestBody';

import { Created, route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { StoredEmoji } from '#src/discord/EmojiStore';
import type { PermissionName } from '#src/discord/permissions';
import type { Broken } from '#src/discord/schemas/problems';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';
import type { RESTPatchAPIGuildEmojiJSONBody, RESTPostAPIGuildEmojiJSONBody } from 'discord-api-types/v10';

const nameAllowed = reports(function* ({ name }: { readonly name?: string | undefined }): Broken {
    if (name === undefined || /^\w+$/.test(name)) return;
    yield broken(['name'], 'STRING_TYPE_REGEX', 'String value did not match validation regex.');
});
const newEmoji = requestBody<RESTPostAPIGuildEmojiJSONBody>('POST /guilds/{guild_id}/emojis').check(nameAllowed);
export const changedEmoji = requestBody<RESTPatchAPIGuildEmojiJSONBody>(
    'PATCH /guilds/{guild_id}/emojis/{emoji_id}'
).check(nameAllowed);

const MAX_EMOJI_KB = 2048; // the docs have 256 KiB, but Discord accepts larger files
const { CreateGuildExpressions: CREATE, ManageGuildExpressions: MANAGE } = PermissionFlagsBits;

interface EmojiPlace {
    readonly owner: string;
    readonly isApplication: boolean;
    readonly held: bigint;
    readonly requirePermission: (permission: PermissionName) => void;
}

interface FoundEmoji extends EmojiPlace {
    readonly emoji: StoredEmoji;
    readonly canChange: boolean;
}

export function emojiRoutes(context: RouteContext): Route[] {
    const { world } = context;
    const placeOf = (request: ApiRequest): EmojiPlace => {
        // Discord doesn't check permissions for the application's own emojis
        if (request.param('guild') === '') {
            return { owner: world.applicationId, isApplication: true, held: CREATE | MANAGE, requirePermission: noop };
        }
        const guild = context.guild(request);
        return {
            owner: guild.id,
            isApplication: false,
            held: world.caller.permissions(guild),
            requirePermission: (permission) => world.caller.requireInGuild(guild, permission)
        };
    };
    const find = (request: ApiRequest): FoundEmoji => {
        const place = placeOf(request);
        const emoji = world.emojis.of(place.owner).find(({ id }) => id === request.param('emoji'));
        if (!emoji) throw Refusal.unknown('emoji');
        const isOwn = emoji.user.id === world.caller.user.id;
        return { ...place, emoji, canChange: hasAll(place.held, MANAGE) || (isOwn && hasAll(place.held, CREATE)) };
    };
    const changeable = (request: ApiRequest): FoundEmoji => {
        const found = find(request);
        if (!found.canChange) found.requirePermission('ManageGuildExpressions');
        return found;
    };

    return ['/applications/:app/emojis', '/guilds/:guild/emojis'].flatMap((path) => [
        route('GET', path, (request) => {
            const { owner, isApplication, held } = placeOf(request);
            const emojis = world.emojis.of(owner);
            if (isApplication) return { items: emojis };
            return (held & (CREATE | MANAGE)) === NO_PERMISSIONS ? emojis.map(emojiPayload) : emojis;
        }),
        route('POST', path, (request) => {
            const { owner, isApplication, requirePermission } = placeOf(request);
            requirePermission('CreateGuildExpressions');
            const { name, image, roles } = request.parse(newEmoji);
            const emoji = world.addEmoji(owner, {
                name,
                // reads the bytes because discord.js sends every file as image/jpg
                animated: isAnimated(emojiFile(image, isApplication)),
                user: world.caller.user,
                ...(roles && { roles })
            });
            return new Created(emojiPayload(emoji));
        }),
        route('GET', `${path}/:emoji`, (request) => {
            const { emoji, canChange } = find(request);
            return canChange ? emoji : emojiPayload(emoji);
        }),
        route('PATCH', `${path}/:emoji`, (request) => {
            const { owner, emoji } = changeable(request);
            const { name, roles } = request.parse(changedEmoji);
            Object.assign(emoji, name && { name }, roles && { roles });
            world.emitEmojis(owner);
            return emojiPayload(emoji);
        }),
        route('DELETE', `${path}/:emoji`, (request) => {
            const { owner, emoji } = changeable(request);
            world.emojis.remove(owner, emoji);
            world.emitEmojis(owner);
        })
    ]);
}

function emojiFile(image: string, isApplication: boolean): Buffer {
    const file = bytesIn(image);
    if (!file) {
        // for a server's emoji, Discord returns the same error as for a missing image
        const [code, message] =
            isApplication && image !== ''
                ? ['BINARY_TYPE_INVALID_DATA_URI', 'Invalid data URI']
                : ['BASE_TYPE_REQUIRED', 'This field is required'];
        throw Refusal.invalidField('image', code, message, 'The image has to be a data URI with base64 data.');
    }
    if (file.length > MAX_EMOJI_KB * 1024) {
        const message = `File cannot be larger than ${MAX_EMOJI_KB.toFixed(1)} kb.`;
        throw Refusal.invalidField('image', 'BINARY_TYPE_MAX_SIZE', message);
    }
    if (!isAccepted(file)) {
        const code = RESTJSONErrorCodes.InvalidFileUploaded;
        throw new Refusal(HttpStatus.BadRequest, code, 'Invalid Asset', { hint: ACCEPTED_HINT });
    }
    return file;
}
