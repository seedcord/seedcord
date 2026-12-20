import { WEB_SCHEMES, checkLabel, checkOptionalText, checkType, checkUrl } from './checks';
import { MAX_ITEM_DESCRIPTION_LENGTH, MAX_LABEL_LENGTH, MAX_LINK_URL_LENGTH } from './limits';
import { toEmoji } from './toEmoji';
import { MENU_LINK_STYLE, TYPE } from './wire';

import type { LinkMenuItemProps } from './components';
import type { Path } from './tree';
import type { APIMenuActionItemComponentWithURL } from 'discord-api-types/v10';

export function toLinkMenuItem(
    { url, label, description, emoji, disabled }: LinkMenuItemProps,
    path: Path
): APIMenuActionItemComponentWithURL {
    checkUrl('The <LinkMenuItem> url', url, WEB_SCHEMES, MAX_LINK_URL_LENGTH, path);
    checkLabel('LinkMenuItem', label, MAX_LABEL_LENGTH, path);
    checkOptionalText('The <LinkMenuItem> description', description, MAX_ITEM_DESCRIPTION_LENGTH, path);
    checkType('The <LinkMenuItem> disabled', disabled, 'boolean', path);
    const shownEmoji = toEmoji('LinkMenuItem', emoji, path);

    return {
        type: TYPE.MenuActionItem,
        style: MENU_LINK_STYLE,
        url,
        label,
        ...(description !== undefined && { description }),
        ...(shownEmoji && { emoji: shownEmoji }),
        ...(disabled !== undefined && { disabled })
    };
}
