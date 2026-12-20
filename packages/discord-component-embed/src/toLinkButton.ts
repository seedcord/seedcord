import { WEB_SCHEMES, checkLength, checkType, checkUrl, isFilled } from './checks';
import { ComponentEmbedError } from './ComponentEmbedError';
import { MAX_LABEL_LENGTH, MAX_LINK_URL_LENGTH } from './limits';
import { toEmoji } from './toEmoji';
import { LINK_STYLE, TYPE } from './wire';

import type { LinkButtonProps } from './components';
import type { Path } from './tree';
import type { APIButtonComponentWithURL } from 'discord-api-types/v10';

export function toLinkButton({ url, label, emoji, disabled }: LinkButtonProps, path: Path): APIButtonComponentWithURL {
    checkUrl('The <LinkButton> url', url, WEB_SCHEMES, MAX_LINK_URL_LENGTH, path);
    checkType('The <LinkButton> label', label, 'string', path);
    checkType('The <LinkButton> disabled', disabled, 'boolean', path);

    const shownEmoji = toEmoji('LinkButton', emoji, path);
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
        ...(shownEmoji && { emoji: shownEmoji }),
        ...(disabled !== undefined && { disabled })
    };
}
