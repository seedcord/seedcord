import { checkLabel, checkOptionalText, checkType, checkUrl } from './checks';
import { ComponentEmbedError } from './ComponentEmbedError';
import { LinkMenuItem, OverflowMenuGroup, OverflowMenu } from './components';
import {
    MAX_ITEM_DESCRIPTION_LENGTH,
    MAX_LABEL_LENGTH,
    MAX_LINK_URL_LENGTH,
    MAX_MENU_ITEMS,
    WEB_SCHEMES
} from './limits';
import { emojiToShow, toEmoji } from './toLinkButton';
import { childrenOf } from './tree';
import { MENU_LINK_STYLE, TYPE } from './wire';

import type { Collector } from './collector';
import type { LinkMenuItemProps, OverflowMenuGroupProps, OverflowMenuProps } from './components';
import type { Path, Placed } from './tree';
import type {
    APIMenuActionItemComponentWithURL,
    APIOverflowMenuComponent,
    APIOverflowMenuGroup
} from 'discord-api-types/v10';

export function toOverflowMenu(
    { children }: OverflowMenuProps,
    path: Path,
    collector: Collector
): APIOverflowMenuComponent {
    const placed = childrenOf(OverflowMenu, path, children, [LinkMenuItem, OverflowMenuGroup], MAX_MENU_ITEMS);
    const groupCount = placed.filter(({ element }) => element.type === OverflowMenuGroup).length;
    if (groupCount === 0) {
        return { type: TYPE.OverflowMenu, groups: [{ components: collector.map(placed, toLinkMenuItem) }] };
    }
    if (groupCount < placed.length) {
        throw new ComponentEmbedError(
            'InvalidStructure',
            "<OverflowMenu> can't mix <LinkMenuItem> and <OverflowMenuGroup> children. Wrap the loose <LinkMenuItem>s in an <OverflowMenuGroup>.",
            { path }
        );
    }

    const groups = collector.map(placed, (group) =>
        toOverflowMenuGroup(group.element.props as OverflowMenuGroupProps, group.path, collector)
    );
    const perGroup = groups.map((group) => group.components.length);
    const total = perGroup.reduce((sum, count) => sum + count, 0);
    if (total > MAX_MENU_ITEMS) {
        throw new ComponentEmbedError(
            'OverLimit',
            `The <OverflowMenu> holds ${String(total)} <LinkMenuItem>s across its groups (${perGroup.join(' + ')}). Discord allows ${String(MAX_MENU_ITEMS)} across all of them.`,
            { path }
        );
    }
    return { type: TYPE.OverflowMenu, groups };
}

function toOverflowMenuGroup(
    { label, children }: OverflowMenuGroupProps,
    path: Path,
    collector: Collector
): APIOverflowMenuGroup {
    checkOptionalText('The <OverflowMenuGroup> label', label, MAX_LABEL_LENGTH, path);
    return {
        ...(label !== undefined && { label }),
        components: collector.map(
            childrenOf(OverflowMenuGroup, path, children, [LinkMenuItem], MAX_MENU_ITEMS),
            toLinkMenuItem
        )
    };
}

function toLinkMenuItem({ element, path }: Placed): APIMenuActionItemComponentWithURL {
    // childrenOf already checked that this is a <LinkMenuItem>
    const { url, label, description, emoji, disabled } = element.props as LinkMenuItemProps;
    checkUrl('The <LinkMenuItem> url', url, WEB_SCHEMES, MAX_LINK_URL_LENGTH, path);
    checkLabel('LinkMenuItem', label, MAX_LABEL_LENGTH, path);
    checkOptionalText('The <LinkMenuItem> description', description, MAX_ITEM_DESCRIPTION_LENGTH, path);
    checkType('The <LinkMenuItem> disabled', disabled, 'boolean', path);
    const shownEmoji = emojiToShow('LinkMenuItem', emoji, path);

    return {
        type: TYPE.MenuActionItem,
        style: MENU_LINK_STYLE,
        url,
        label,
        ...(description !== undefined && { description }),
        ...(shownEmoji && { emoji: toEmoji(shownEmoji) }),
        ...(disabled !== undefined && { disabled })
    };
}
