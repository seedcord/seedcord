import { ComponentEmbedError } from './ComponentEmbedError';
import { TYPE } from './wire';

import type { Collector } from './collector';
import type { Path } from './tree';
import type {
    APIComponentInContainer,
    APIComponentInMessageActionRow,
    APIContainerComponent,
    APIMenuActionItemComponent,
    APISectionAccessoryComponent
} from 'discord-api-types/v10';

// from the component embed docs
export const MAX_COMPONENTS = 40;
export const MAX_ITEMS_ACROSS_GALLERIES = 10;
export const MAX_MEDIA_URL_LENGTH = 2048;
// discord counts the bytes it receives, escapes included
export const MAX_JSON_BYTES = 3000;

// discord's crawler doesn't render the preview past any of these
export const MAX_SECTION_TEXTS = 3;
export const MAX_ROW_COMPONENTS = 5;
export const MAX_ITEMS_PER_GALLERY = 10;
export const MAX_COLLAPSIBLE_ITEMS = 10;
export const MAX_MENU_ITEMS = 8;
export const MAX_LABEL_LENGTH = 80;
export const MAX_COLLAPSIBLE_LABEL_LENGTH = 100;
export const MAX_ITEM_DESCRIPTION_LENGTH = 100;
export const MAX_LINK_URL_LENGTH = 512;
export const MAX_MEDIA_DESCRIPTION_LENGTH = 1024;
export const MAX_ACCENT_COLOR = 0xff_ff_ff;

export function checkComponentLimits(component: APIContainerComponent, collector: Collector): void {
    collector.map([checkComponentCount, checkGalleryItemCount], (check) => {
        check(component);
    });
}

function checkComponentCount(component: APIContainerComponent): void {
    const count = countComponents(component);
    if (count > MAX_COMPONENTS) {
        throw new ComponentEmbedError(
            'OverLimit',
            `This component embed has ${String(count)} components. Discord allows ${String(MAX_COMPONENTS)}, and the <Container>, buttons, thumbnails, and menu items all count toward that. Gallery items, collapsible items, and menu groups don't. Merge neighboring <TextDisplay>s into one, or remove some components.`
        );
    }
}

export function embedStats(component: APIContainerComponent): { components: number; galleryItems: number } {
    return { components: countComponents(component), galleryItems: sum(itemsPerGallery(component)) };
}

function itemsPerGallery(component: APIContainerComponent): number[] {
    return componentsIn(component).flatMap((child) => (child.type === TYPE.MediaGallery ? [child.items.length] : []));
}

function sum(counts: readonly number[]): number {
    return counts.reduce((total, count) => total + count, 0);
}

function checkGalleryItemCount(component: APIContainerComponent): void {
    checkTotal({
        counts: itemsPerGallery(component),
        max: MAX_ITEMS_ACROSS_GALLERIES,
        holder: 'The galleries in this component embed hold',
        items: 'items',
        fix: `Remove some, or show them as <Section> thumbnails, which don't count toward the ${String(MAX_ITEMS_ACROSS_GALLERIES)}.`
    });
}

interface Total {
    counts: readonly number[];
    max: number;
    holder: string;
    items: string;
    fix?: string;
    path?: Path;
}

export function checkTotal({ counts, max, holder, items, fix, path = [] }: Total): void {
    const total = sum(counts);
    if (total <= max) return;
    throw new ComponentEmbedError(
        'OverLimit',
        `${holder} ${String(total)} ${items} (${counts.join(' + ')}). Discord allows ${String(max)} across all of them.${fix === undefined ? '' : ` ${fix}`}`,
        { path }
    );
}

export function checkJsonSize(json: string): void {
    const bytes = new TextEncoder().encode(json).byteLength;
    if (bytes > MAX_JSON_BYTES) {
        throw new ComponentEmbedError(
            'OverLimit',
            `This component embed's JSON is ${String(bytes)} bytes, over Discord's limit of ${String(MAX_JSON_BYTES)}. Shorten its text or its URLs.`
        );
    }
}

type Counted =
    | APIContainerComponent
    | APIComponentInContainer
    | APIComponentInMessageActionRow
    | APISectionAccessoryComponent
    | APIMenuActionItemComponent;

function countComponents(component: APIContainerComponent): number {
    return componentsIn(component).length;
}

function componentsIn(component: Counted): Counted[] {
    return [component, ...childrenIn(component).flatMap(componentsIn)];
}

function childrenIn(component: Counted): Counted[] {
    switch (component.type) {
        case TYPE.Container:
        case TYPE.ActionRow: {
            return component.components;
        }
        case TYPE.Section: {
            return [...component.components, component.accessory];
        }
        // discord counts what a collapsible item or a menu group holds, but not the item or the group
        case TYPE.Collapsible: {
            return component.items.flatMap((item) => item.components);
        }
        case TYPE.OverflowMenu: {
            return component.groups.flatMap((group) => group.components);
        }
        default: {
            return [];
        }
    }
}
