import { omit } from 'es-toolkit';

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

const ANIMATED_IMAGE = /^data:image\/gif/;

export function emojiRoutes(context: RouteContext): Route[] {
    const { world } = context;
    const ownerOf = (request: ApiRequest, ...needs: PermissionName[]): string =>
        request.param('guild') === '' ? world.applicationId : context.guild(request, ...needs).id;
    const managedOwnerOf = (request: ApiRequest): string => ownerOf(request, 'ManageGuildExpressions');
    const find = (owner: string, request: ApiRequest): StoredEmoji => {
        const found = world.emojis.of(owner).find(({ id }) => id === request.param('emoji'));
        if (!found) throw Refusal.unknown('emoji');
        return found;
    };

    return ['/applications/:app/emojis', '/guilds/:guild/emojis'].flatMap((path) => [
        route('GET', path, (request) => {
            const owner = ownerOf(request);
            const emojis = world.emojis.of(owner);
            return owner === world.applicationId ? { items: emojis } : emojis;
        }),
        route('POST', path, (request) => {
            const owner = managedOwnerOf(request);
            const { name, image, roles } = request.parse(newEmoji);
            const emoji = world.addEmoji(owner, {
                name,
                animated: ANIMATED_IMAGE.test(image),
                ...(roles && { roles })
            });
            return new Created(omit(emoji, ['user']));
        }),
        route('GET', `${path}/:emoji`, (request) => find(ownerOf(request), request)),
        route('PATCH', `${path}/:emoji`, (request) => {
            const owner = managedOwnerOf(request);
            const { name, roles } = request.parse(changedEmoji);
            const emoji = Object.assign(find(owner, request), name && { name }, roles && { roles });
            world.emitEmojis(owner);
            return omit(emoji, ['user']);
        }),
        route('DELETE', `${path}/:emoji`, (request) => {
            const owner = managedOwnerOf(request);
            world.emojis.remove(owner, find(owner, request));
            world.emitEmojis(owner);
        })
    ]);
}
