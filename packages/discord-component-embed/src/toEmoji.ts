import { checkType, isFilled } from './checks';

import type { Path } from './tree';
import type { APIMessageComponentEmoji } from 'discord-api-types/v10';

export function toEmoji(
    owner: string,
    emoji: APIMessageComponentEmoji | undefined,
    path: Path
): APIMessageComponentEmoji | undefined {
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
