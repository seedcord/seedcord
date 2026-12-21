import { checkKeys } from './checkKeys';
import { describeValue, joinList } from './checks';
import { ComponentEmbedError } from './ComponentEmbedError';
import {
    ActionRow,
    Collapsible,
    CollapsibleItem,
    Container,
    LinkButton,
    LinkMenuItem,
    MediaGallery,
    MediaGalleryItem,
    OverflowMenu,
    OverflowMenuGroup,
    Section,
    Separator,
    TextDisplay,
    Thumbnail
} from './components';
import { createElement } from './element';
import { jsonPaths } from './tree';
import { LINK_STYLE, MENU_LINK_STYLE, SPACING, THUMBNAIL_SIZE, TYPE } from './wire';

import type { Collector } from './collector';
import type { EmbedElement } from './element';
import type { Path } from './tree';

type JsonObject = Readonly<Record<string, unknown>>;
type WireType = (typeof TYPE)[keyof typeof TYPE];
type Convert = (node: unknown, path: Path) => EmbedElement;
type Builder = (node: JsonObject, path: Path) => EmbedElement;

// discord keeps component ids in 32 bits. its crawler skips the preview for -1 or 2147483648
const MAX_ID = 2_147_483_647;

export class PayloadReader {
    private readonly ids = new Set<number>();

    private readonly toComponent: Convert = (node, path) => atJsonPath(this.build(node, path), path);

    private readonly galleryItem = this.entryOf({
        element: MediaGalleryItem,
        name: 'A gallery item',
        example: '{ "media": { "url": "https://..." } }',
        keys: ['media', 'description', 'spoiler'],
        props: (node, path) => toMediaProps(node, 'A gallery item', path)
    });

    private readonly collapsibleItem = this.entryOf({
        element: CollapsibleItem,
        name: 'A collapsible item',
        example: '{ "label": "Details", "components": [...] }',
        keys: ['label', 'description', 'expanded', 'components'],
        props: (node) => ({ label: node.label, description: node.description, expanded: node.expanded })
    });

    private readonly overflowMenuGroup = this.entryOf({
        element: OverflowMenuGroup,
        name: 'An overflow menu group',
        example: '{ "components": [...] }',
        keys: ['label', 'components'],
        props: (node) => ({ label: node.label })
    });

    private readonly builders: Record<WireType, Builder> = {
        [TYPE.Container]: (node, path) => {
            checkKeys(node, 'A container', ['type', 'id', 'accent_color', 'spoiler', 'components'], path);
            return createElement(
                Container,
                {
                    // discord-api-types allows null
                    accentColor: node.accent_color ?? undefined,
                    spoiler: node.spoiler
                },
                this.list({ node, name: 'A container', path }, 'components', this.toComponent)
            );
        },
        [TYPE.TextDisplay]: (node, path) => {
            checkKeys(node, 'A text display', ['type', 'id', 'content'], path);
            if (typeof node.content !== 'string') {
                throw new ComponentEmbedError(
                    'InvalidProp',
                    `A text display's content has to be a string, got ${describeValue(node.content)}.`,
                    { path }
                );
            }
            return createElement(TextDisplay, null, node.content);
        },
        [TYPE.Section]: (node, path) => {
            checkKeys(node, 'A section', ['type', 'id', 'components', 'accessory'], path);
            return createElement(
                Section,
                {
                    accessory:
                        node.accessory === undefined
                            ? undefined
                            : this.toComponent(node.accessory, [...path, 'accessory'])
                },
                this.list({ node, name: 'A section', path }, 'components', this.toComponent)
            );
        },
        [TYPE.Thumbnail]: (node, path) => {
            checkKeys(node, 'A thumbnail', ['type', 'id', 'media', 'description', 'spoiler', 'size'], path);
            return createElement(Thumbnail, {
                ...toMediaProps(node, 'A thumbnail', path),
                size: nameFor('A thumbnail size', node.size, THUMBNAIL_SIZE, path)
            });
        },
        [TYPE.Separator]: (node, path) => {
            checkKeys(node, 'A separator', ['type', 'id', 'divider', 'spacing'], path);
            return createElement(Separator, {
                divider: node.divider,
                spacing: nameFor('A separator spacing', node.spacing, SPACING, path)
            });
        },
        [TYPE.ActionRow]: this.listOf(ActionRow, 'An action row', 'components', this.toComponent),
        [TYPE.MediaGallery]: this.listOf(MediaGallery, 'A media gallery', 'items', this.galleryItem),
        [TYPE.OverflowMenu]: this.listOf(OverflowMenu, 'An overflow menu', 'groups', this.overflowMenuGroup),
        [TYPE.Collapsible]: this.listOf(Collapsible, 'A collapsible', 'items', this.collapsibleItem),
        [TYPE.Button]: linkOf({
            element: LinkButton,
            name: 'A button',
            kind: 'link buttons',
            style: LINK_STYLE,
            props: ['url', 'label', 'emoji', 'disabled']
        }),
        [TYPE.MenuActionItem]: linkOf({
            element: LinkMenuItem,
            name: 'A menu item',
            kind: 'link menu items',
            style: MENU_LINK_STYLE,
            props: ['url', 'label', 'description', 'emoji', 'disabled']
        })
    };

    constructor(private readonly collector: Collector) {}

    // JSON.parse and JS callers skip the type check
    public payload(payload: unknown): EmbedElement {
        if (!isObject(payload) || !isObject(payload.component)) {
            throw new ComponentEmbedError(
                'InvalidStructure',
                `A component embed payload is an object like { "component": { "type": 17, ... } }, got ${describeValue(payload)}.`
            );
        }
        checkKeys(payload, 'A component embed payload', ['component'], []);
        return this.toComponent(payload.component, ['component']);
    }

    private build(node: unknown, path: Path): EmbedElement {
        if (!isObject(node)) throw notAComponent(node, path);
        if (!isWireType(node.type)) throw typeNotAllowed(node, path);
        this.checkId(node.id, path);
        return this.builders[node.type](node, path);
    }

    private listOf(element: unknown, name: string, key: string, convert: Convert): Builder {
        return (node, path) => {
            checkKeys(node, name, ['type', 'id', key], path);
            return createElement(element, null, this.list({ node, name, path }, key, convert));
        };
    }

    // returns [] for a missing list because toComponentEmbed reports the child count that the parent needs
    private list({ node, name, path }: Parent, key: string, convert: Convert): EmbedElement[] {
        const children = node[key];
        if (children === undefined) return [];
        if (!Array.isArray(children)) {
            throw new ComponentEmbedError(
                'InvalidProp',
                `${name}'s "${key}" has to be an array, got ${describeValue(children)}.`,
                { path }
            );
        }
        return this.collector.map([...children.entries()], ([index, child]) =>
            convert(child, [...path, key, String(index)])
        );
    }

    // reads list items that don't have a type, like gallery items, collapsible items, and menu groups
    private entryOf({ element, name, example, keys, props }: Entry): Convert {
        return (value, path) => {
            if (!isObject(value)) {
                throw new ComponentEmbedError(
                    'InvalidStructure',
                    `${name} has to be an object like ${example}, got ${describeValue(value)}.`,
                    { path }
                );
            }
            checkKeys(value, name, keys, path);
            const children = keys.includes('components')
                ? [this.list({ node: value, name, path }, 'components', this.toComponent)]
                : [];
            return atJsonPath(createElement(element, props(value, path), ...children), path);
        };
    }

    private checkId(id: unknown, path: Path): void {
        if (id === undefined) return;
        if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0 || id > MAX_ID) {
            throw new ComponentEmbedError(
                'InvalidProp',
                `An id has to be a whole number from 0 to ${String(MAX_ID)}, got ${describeValue(id)}.`,
                { path }
            );
        }
        if (this.ids.has(id)) {
            throw new ComponentEmbedError(
                'InvalidProp',
                `Another component already has the id ${String(id)}. No two components in an embed can share one.`,
                { path }
            );
        }
        this.ids.add(id);
    }
}

interface Parent {
    node: JsonObject;
    name: string;
    path: Path;
}

interface Entry {
    element: unknown;
    name: string;
    example: string;
    keys: readonly string[];
    props: (node: JsonObject, path: Path) => Record<string, unknown>;
}

interface Link {
    element: unknown;
    name: string;
    kind: string;
    style: number;
    props: readonly string[];
}

function isObject(value: unknown): value is JsonObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function atJsonPath(element: EmbedElement, path: Path): EmbedElement {
    jsonPaths.set(element, path);
    return element;
}

function isWireType(type: unknown): type is WireType {
    const allowed: readonly unknown[] = Object.values(TYPE);
    return allowed.includes(type);
}

function notAComponent(node: unknown, path: Path): ComponentEmbedError {
    return new ComponentEmbedError(
        'InvalidStructure',
        `A component has to be an object with a type, got ${describeValue(node)}.`,
        { path }
    );
}

function typeNotAllowed(node: JsonObject, path: Path): ComponentEmbedError {
    if (node.type === undefined) return notAComponent(node, path);
    const allowed = Object.values(TYPE).toSorted((a, b) => a - b);
    return new ComponentEmbedError(
        'InvalidStructure',
        `Type ${describeValue(node.type)} can't go in a component embed. It takes types ${joinList(allowed.map(String), 'and')}.`,
        { path }
    );
}

function linkOf({ element, name, kind, style, props }: Link): Builder {
    return (node, path) => {
        if (node.style !== style) {
            throw new ComponentEmbedError(
                'InvalidStructure',
                `A component embed only takes ${kind}, which have style ${String(style)} and a url. ${node.style === undefined ? "This one doesn't have a style." : `This one has style ${describeValue(node.style)}.`}`,
                { path }
            );
        }
        // any other key makes discord fall back to the Open Graph card
        checkKeys(node, name, ['type', 'id', 'style', ...props], path);
        if (node.emoji !== undefined) {
            if (!isObject(node.emoji)) {
                throw new ComponentEmbedError(
                    'InvalidProp',
                    `${name}'s emoji has to be an object like { "name": "😀" }, got ${describeValue(node.emoji)}.`,
                    { path }
                );
            }
            checkKeys(node.emoji, `${name}'s emoji`, ['id', 'name', 'animated'], path);
        }
        return createElement(element, Object.fromEntries(props.map((key) => [key, node[key]])));
    };
}

function nameFor(what: string, wire: unknown, names: Readonly<Record<string, number>>, path: Path): string | undefined {
    if (wire === undefined) return undefined;
    const entries = Object.entries(names);
    const match = entries.find(([, value]) => value === wire);
    if (match) return match[0];

    const allowed = joinList(
        entries.map(([name, value]) => `${String(value)} (${name})`),
        'or'
    );
    throw new ComponentEmbedError('InvalidProp', `${what} has to be ${allowed}, got ${describeValue(wire)}.`, {
        path
    });
}

function toMediaProps(node: JsonObject, what: string, path: Path): Record<string, unknown> {
    if (!isObject(node.media)) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `${what}'s media has to be an object like { "url": "https://..." }, got ${describeValue(node.media)}.`,
            { path }
        );
    }
    // discord shows the Open Graph card for any other media key, including the ones that its API adds
    checkKeys(node.media, `${what}'s media`, ['url'], path);
    return { url: node.media.url, description: node.description, spoiler: node.spoiler };
}
