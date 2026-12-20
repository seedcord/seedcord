import type { SeparatorProps, ThumbnailProps } from './components';
import type {
    ButtonStyle,
    ComponentType,
    MenuActionItemStyle,
    SeparatorSpacingSize,
    ThumbnailSize
} from 'discord-api-types/v10';

type UsedComponentType =
    | 'ActionRow'
    | 'Button'
    | 'Collapsible'
    | 'Container'
    | 'MediaGallery'
    | 'MenuActionItem'
    | 'OverflowMenu'
    | 'Section'
    | 'Separator'
    | 'TextDisplay'
    | 'Thumbnail';

export const TYPE: { readonly [Name in UsedComponentType]: (typeof ComponentType)[Name] } = {
    ActionRow: 1,
    Button: 2,
    Section: 9,
    TextDisplay: 10,
    Thumbnail: 11,
    MediaGallery: 12,
    Separator: 14,
    Container: 17,
    Collapsible: 24,
    OverflowMenu: 25,
    MenuActionItem: 26
};
export const LINK_STYLE: ButtonStyle.Link = 5;
export const MENU_LINK_STYLE: MenuActionItemStyle.Link = 3;
export const SPACING: Readonly<Record<NonNullable<SeparatorProps['spacing']>, SeparatorSpacingSize>> = {
    small: 1,
    large: 2
};
export const THUMBNAIL_SIZE: Readonly<Record<NonNullable<ThumbnailProps['size']>, ThumbnailSize>> = {
    largeResponsive: 0,
    large: 1,
    mediumResponsive: 2,
    medium: 3,
    small: 4
};
