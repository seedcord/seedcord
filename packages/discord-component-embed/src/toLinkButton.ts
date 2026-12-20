import { checkLength, checkType, checkUrl, isFilled } from './checks';
import { ComponentEmbedError } from './ComponentEmbedError';
import { MAX_LABEL_LENGTH, MAX_LINK_URL_LENGTH, WEB_SCHEMES } from './limits';
import { LINK_STYLE, TYPE } from './wire';

import type { LinkButtonProps } from './components';
import type { Path } from './tree';
import type { APIButtonComponentWithURL, APIMessageComponentEmoji } from 'discord-api-types/v10';

export function toLinkButton({ url, label, emoji, disabled }: LinkButtonProps, path: Path): APIButtonComponentWithURL {
    checkUrl('The <LinkButton> url', url, WEB_SCHEMES, MAX_LINK_URL_LENGTH, path);
    checkType('The <LinkButton> label', label, 'string', path);
    checkType('The <LinkButton> disabled', disabled, 'boolean', path);

    const shownEmoji = emojiToShow('LinkButton', emoji, path);
    if (!isFilled(label) && !shownEmoji) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `<LinkButton> needs a label, an emoji, or both. Its url is ${url}.`,
            { path }
        );
    }

    if (isFilled(label)) checkLength('The <LinkButton> label', label, MAX_LABEL_LENGTH, path);

    return {
        type: TYPE.Button,
        style: LINK_STYLE,
        url,
        ...(isFilled(label) && { label }),
        ...(shownEmoji && { emoji: toEmoji(shownEmoji) }),
        ...(disabled !== undefined && { disabled })
    };
}

export function emojiToShow(
    owner: string,
    emoji: APIMessageComponentEmoji | undefined,
    path: Path
): APIMessageComponentEmoji | undefined {
    checkType(`The <${owner}> emoji id`, emoji?.id, 'string', path);
    checkType(`The <${owner}> emoji name`, emoji?.name, 'string', path);
    checkType(`The <${owner}> emoji animated`, emoji?.animated, 'boolean', path);
    return isFilled(emoji?.id) || isFilled(emoji?.name) ? emoji : undefined;
}

// an emoji object from discord's API also has roles and user
export function toEmoji({ id, name, animated }: APIMessageComponentEmoji): APIMessageComponentEmoji {
    return {
        ...(id !== undefined && { id }),
        ...(name !== undefined && { name }),
        ...(animated !== undefined && { animated })
    };
}
