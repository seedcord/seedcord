import { checkType, describeValue, isFilled } from './checks';
import { ComponentEmbedError } from './ComponentEmbedError';

import type { Path } from './tree';
import type { APIMessageComponentEmoji } from 'discord-api-types/v10';

export function toEmoji(
    owner: string,
    emoji: APIMessageComponentEmoji | undefined,
    path: Path
): APIMessageComponentEmoji | undefined {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a JS caller can pass any value
    if (emoji !== undefined && (typeof emoji !== 'object' || emoji === null)) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `The <${owner}> emoji must be an object like { "name": "📖" }, got ${describeValue(emoji)}.`,
            { path }
        );
    }
    checkType(`The <${owner}> emoji id`, emoji?.id, 'string', path);
    checkType(`The <${owner}> emoji name`, emoji?.name, 'string', path);
    checkType(`The <${owner}> emoji animated`, emoji?.animated, 'boolean', path);
    if (!isFilled(emoji?.id) && !isFilled(emoji?.name)) return undefined;

    // an emoji object from discord's API also has roles and user
    const { id, name, animated } = emoji;
    return {
        ...(id !== undefined && { id }),
        ...(name !== undefined && { name }),
        ...(animated !== undefined && { animated })
    };
}
