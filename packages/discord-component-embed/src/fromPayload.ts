import { checkKeys } from './checkKeys';
import { describeValue, joinList } from './checks';
import { collectInto, throwFirst } from './collector';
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
    OverflowMenuGroup,
    OverflowMenu,
    Section,
    Separator,
    TextDisplay,
    Thumbnail
} from './components';
import { createElement } from './element';
import { checkJsonSize } from './limits';
import { collectErrors } from './toComponentEmbed';
import { jsonPaths } from './tree';
import { LINK_STYLE, MENU_LINK_STYLE, SPACING, THUMBNAIL_SIZE, TYPE } from './wire';

import type { Collector } from './collector';
import type { EmbedElement } from './element';
import type { ComponentEmbedPayload } from './toComponentEmbed';
import type { Path } from './tree';

type JsonObject = Readonly<Record<string, unknown>>;
type Convert = (node: unknown, path: Path, walk: Walk) => EmbedElement;

interface Walk {
    ids: Set<number>;
    collector: Collector;
}

// discord keeps component ids in 32 bits. its crawler skips the preview for -1 or 2147483648
const MAX_ID = 2_147_483_647;

/**
 * Turns a component embed's JSON back into a tree. Use it to check JSON you wrote by hand or got from somewhere else.
 * Pass the result to {@link toComponentEmbed} or {@link toComponentEmbedJson}. They throw the same errors they
 * throw for a tree built with JSX.
 *
 * @throws A {@link ComponentEmbedError} when the JSON can't become a tree, like a component with a type no embed allows
 * or a separator spacing other than 1 or 2. Its `path` lists the JSON keys that lead to the problem.
 *
 * @example
 * ```ts
 * // parsed JSON goes straight in
 * const payload = JSON.parse(await readFile('embed.json', 'utf8'));
 * toComponentEmbed(fromPayload(payload));
 * ```
 *
 * @example
 * ```ts
 * // annotate an object you write in code to get autocomplete and type errors
 * const card: ComponentEmbedPayload = {
 *     component: { type: 17, components: [{ type: 10, content: '# Hello' }] }
 * };
 * toComponentEmbedScript(fromPayload(card));
 * ```
 */
export function fromPayload(payload: ComponentEmbedPayload): EmbedElement {
    return readPayload(payload, throwFirst);
}

// the first error in each broken component
export function collectPayloadErrors(payload: unknown, sentJson: string): ComponentEmbedError[] {
    const errors: ComponentEmbedError[] = [];
    const collector = collectInto(errors);
    collector.map([sentJson], checkJsonSize);
    const sizeErrors = errors.length;
    try {
        const tree = readPayload(payload, collector);
        if (errors.length === sizeErrors) errors.push(...collectErrors(tree));
    } catch (error) {
        if (!(error instanceof ComponentEmbedError)) throw error;
        errors.push(error);
    }
    return errors;
}

// JSON.parse and JS callers skip the type check
function readPayload(payload: unknown, collector: Collector): EmbedElement {
    if (!isObject(payload) || !isObject(payload.component)) {
        throw new ComponentEmbedError(
            'InvalidStructure',
            `A component embed payload is an object like { "component": { "type": 17, ... } }, got ${describeValue(payload)}.`
        );
    }
    checkKeys(payload, 'A component embed payload', ['component'], []);
    return toElement(payload.component, ['component'], { ids: new Set(), collector });
}

function isObject(value: unknown): value is JsonObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toElement(node: unknown, path: Path, walk: Walk): EmbedElement {
    return atJsonPath(buildElement(node, path, walk), path);
}

function atJsonPath(element: EmbedElement, path: Path): EmbedElement {
    jsonPaths.set(element, path);
    return element;
}

type WireType = (typeof TYPE)[keyof typeof TYPE];
type Builder = (node: JsonObject, path: Path, walk: Walk) => EmbedElement;

const BUILDERS: Record<WireType, Builder> = {
    [TYPE.Container]: (node, path, walk) => {
        checkKeys(node, 'A container', ['type', 'id', 'accent_color', 'spoiler', 'components'], path);
        return createElement(
            Container,
            {
                // discord-api-types allows null
                accentColor: node.accent_color ?? undefined,
                spoiler: node.spoiler
            },
            list({ node, name: 'A container', path }, 'components', walk, toElement)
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
    [TYPE.Section]: (node, path, walk) => {
        checkKeys(node, 'A section', ['type', 'id', 'components', 'accessory'], path);
        return createElement(
            Section,
            {
                accessory:
                    node.accessory === undefined ? undefined : toElement(node.accessory, [...path, 'accessory'], walk)
            },
            list({ node, name: 'A section', path }, 'components', walk, toElement)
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
    [TYPE.ActionRow]: listOf(ActionRow, 'An action row', 'components', toElement),
    [TYPE.MediaGallery]: listOf(MediaGallery, 'A media gallery', 'items', toGalleryItem),
    [TYPE.OverflowMenu]: listOf(OverflowMenu, 'An overflow menu', 'groups', toOverflowMenuGroup),
    [TYPE.Collapsible]: listOf(Collapsible, 'A collapsible', 'items', toCollapsibleItem),
    [TYPE.Button]: (node, path) => toLink(node, path, LINKS[TYPE.Button]),
    [TYPE.MenuActionItem]: (node, path) => toLink(node, path, LINKS[TYPE.MenuActionItem])
};

function buildElement(node: unknown, path: Path, walk: Walk): EmbedElement {
    if (!isObject(node)) throw notAComponent(node, path);
    if (!isWireType(node.type)) throw typeNotAllowed(node, path);
    checkId(node.id, path, walk.ids);
    return BUILDERS[node.type](node, path, walk);
}

function listOf(element: unknown, name: string, key: string, convert: Convert): Builder {
    return (node, path, walk) => {
        checkKeys(node, name, ['type', 'id', key], path);
        return createElement(element, null, list({ node, name, path }, key, walk, convert));
    };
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

const LINKS = {
    [TYPE.Button]: {
        element: LinkButton,
        name: 'A button',
        kind: 'link buttons',
        style: LINK_STYLE,
        keys: ['type', 'id', 'style', 'url', 'label', 'emoji', 'disabled']
    },
    [TYPE.MenuActionItem]: {
        element: LinkMenuItem,
        name: 'A menu item',
        kind: 'link menu items',
        style: MENU_LINK_STYLE,
        keys: ['type', 'id', 'style', 'url', 'label', 'description', 'emoji', 'disabled']
    }
};

function toLink(node: JsonObject, path: Path, link: (typeof LINKS)[keyof typeof LINKS]): EmbedElement {
    if (node.style !== link.style) {
        throw new ComponentEmbedError(
            'InvalidStructure',
            `A component embed only takes ${link.kind}, which have style ${String(link.style)} and a url. This one has style ${describeValue(node.style)}.`,
            { path }
        );
    }
    // any other key makes discord fall back to the Open Graph card
    checkKeys(node, link.name, link.keys, path);
    if (node.emoji !== undefined) {
        if (!isObject(node.emoji)) {
            throw new ComponentEmbedError(
                'InvalidProp',
                `${link.name}'s emoji has to be an object like { "name": "😀" }, got ${describeValue(node.emoji)}.`,
                { path }
            );
        }
        checkKeys(node.emoji, `${link.name}'s emoji`, ['id', 'name', 'animated'], path);
    }
    return createElement(link.element, {
        url: node.url,
        label: node.label,
        description: node.description,
        emoji: node.emoji,
        disabled: node.disabled
    });
}

function entryObject(node: unknown, what: string, example: string, path: Path): JsonObject {
    if (!isObject(node)) {
        throw new ComponentEmbedError(
            'InvalidStructure',
            `${what} has to be an object like ${example}, got ${describeValue(node)}.`,
            { path }
        );
    }
    return node;
}

function toOverflowMenuGroup(value: unknown, path: Path, walk: Walk): EmbedElement {
    const node = entryObject(value, 'An overflow menu group', '{ "components": [...] }', path);
    checkKeys(node, 'An overflow menu group', ['label', 'components'], path);
    return atJsonPath(
        createElement(
            OverflowMenuGroup,
            { label: node.label },
            list({ node, name: 'An overflow menu group', path }, 'components', walk, toElement)
        ),
        path
    );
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

function toGalleryItem(value: unknown, path: Path): EmbedElement {
    const node = entryObject(value, 'A gallery item', '{ "media": { "url": "https://..." } }', path);
    checkKeys(node, 'A gallery item', ['media', 'description', 'spoiler'], path);
    return atJsonPath(createElement(MediaGalleryItem, toMediaProps(node, 'A gallery item', path)), path);
}

function toCollapsibleItem(value: unknown, path: Path, walk: Walk): EmbedElement {
    const node = entryObject(value, 'A collapsible item', '{ "label": "Details", "components": [...] }', path);
    checkKeys(node, 'A collapsible item', ['label', 'description', 'expanded', 'components'], path);
    return atJsonPath(
        createElement(
            CollapsibleItem,
            { label: node.label, description: node.description, expanded: node.expanded },
            list({ node, name: 'A collapsible item', path }, 'components', walk, toElement)
        ),
        path
    );
}

interface Parent {
    node: JsonObject;
    name: string;
    path: Path;
}

// the tree checks say how many children a missing list needs
function list({ node, name, path }: Parent, key: string, walk: Walk, convert: Convert): EmbedElement[] {
    const children = node[key];
    if (children === undefined) return [];
    if (!Array.isArray(children)) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `${name}'s "${key}" has to be an array, got ${describeValue(children)}.`,
            { path }
        );
    }
    return walk.collector.map([...children.entries()], ([index, child]) =>
        convert(child, [...path, key, String(index)], walk)
    );
}

function checkId(id: unknown, path: Path, ids: Set<number>): void {
    if (id === undefined) return;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0 || id > MAX_ID) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `An id has to be a whole number from 0 to ${String(MAX_ID)}, got ${describeValue(id)}.`,
            { path }
        );
    }
    if (ids.has(id)) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `Another component already has the id ${String(id)}. No two components in an embed can share one.`,
            { path }
        );
    }
    ids.add(id);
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
