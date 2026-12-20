import { checkLabel, checkOneOf, checkOptionalText, checkType, describeValue, joinList, messageOf } from './checks';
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
import {
    MAX_ACCENT_COLOR,
    MAX_COLLAPSIBLE_ITEMS,
    MAX_COLLAPSIBLE_LABEL_LENGTH,
    MAX_ITEM_DESCRIPTION_LENGTH,
    MAX_ROW_COMPONENTS,
    MAX_SECTION_TEXTS,
    checkComponentLimits,
    checkJsonSize
} from './limits';
import { scriptSafeJson } from './scriptSafeJson';
import { toLinkButton } from './toLinkButton';
import { toMediaGallery, toThumbnail } from './toMediaGallery';
import { toOverflowMenu } from './toOverflowMenu';
import { childrenOf, isElement, nameOf, place, rejectVueVNode } from './tree';
import { SPACING, TYPE } from './wire';

import type { Collector } from './collector';
import type {
    ActionRowProps,
    CollapsibleItemProps,
    CollapsibleProps,
    ContainerProps,
    LinkButtonProps,
    MediaGalleryProps,
    OverflowMenuProps,
    SectionProps,
    SeparatorProps,
    TextDisplayProps,
    ThumbnailProps
} from './components';
import type { EmbedElement, EmbedNode } from './element';
import type { Path, Placed } from './tree';
import type {
    APIActionRowComponent,
    APIButtonComponentWithURL,
    APICollapsibleComponent,
    APICollapsibleItem,
    APIComponentInCollapsibleItem,
    APIContainerComponent,
    APIOverflowMenuComponent,
    APISectionComponent,
    APISeparatorComponent,
    APITextDisplayComponent
} from 'discord-api-types/v10';

const PLACEMENT_HINT = new Map<unknown, string>([
    [Thumbnail, 'Use it as a <Section> accessory'],
    [LinkButton, 'Put it in an <ActionRow> or use it as a <Section> accessory'],
    [MediaGalleryItem, 'Put it in a <MediaGallery>'],
    [OverflowMenu, 'Put it in an <ActionRow> or use it as a <Section> accessory'],
    [OverflowMenuGroup, 'Put it in an <OverflowMenu>'],
    [LinkMenuItem, 'Put it in an <OverflowMenu>'],
    [CollapsibleItem, 'Put it in a <Collapsible>']
]);

const ROW_KINDS: readonly unknown[] = [LinkButton, OverflowMenu];
const LAYOUT_KINDS = [TextDisplay, Section, MediaGallery, Separator, ActionRow];
const CHILD_KINDS = {
    Container: [...LAYOUT_KINDS, Collapsible],
    CollapsibleItem: LAYOUT_KINDS
};

/** The JSON document Discord reads from a page to build a component embed. */
export interface ComponentEmbedPayload {
    component: APIContainerComponent;
}

/**
 * Converts a {@link Container} tree into the JSON document Discord reads for a component embed. To write the JSON
 * into a page, use {@link toComponentEmbedJson} or {@link toComponentEmbedScript}. Both escape it for a `<script>` tag.
 *
 * @throws A {@link ComponentEmbedError} when the tree breaks a rule of the format.
 * @throws A {@link ComponentEmbedError} when your own code throws while the package reads it. Check `error.code` to tell the two apart.
 *
 * @example
 * ```tsx
 * const payload = toComponentEmbed(
 *     <Container accentColor={0xf8f6e8}>
 *         <TextDisplay># seedcord</TextDisplay>
 *     </Container>
 * );
 * // payload.component.accent_color is 16316136
 * // payload.component.components is [{ type: 10, content: '# seedcord' }]
 * ```
 *
 * @example
 * ```tsx
 * // catch a broken preview in CI
 * for (const page of await getAllGuidePages()) {
 *     expect(() => toComponentEmbed(<GuidePreview page={page} />)).not.toThrow();
 * }
 * ```
 */
export function toComponentEmbed(root: EmbedElement): ComponentEmbedPayload {
    return buildEmbed(root, scriptSafeJson).payload;
}

type ToJson = (payload: ComponentEmbedPayload) => string;

// the size check measures the json that toJson returns
export function buildEmbed(root: EmbedElement, toJson: ToJson): { payload: ComponentEmbedPayload; json: string } {
    try {
        const payload = buildPayload(root, throwFirst);
        const json = toJson(payload);
        checkComponentLimits(payload.component, throwFirst);
        checkJsonSize(json);
        return { payload, json };
    } catch (error) {
        throw asEmbedError(error);
    }
}

export function collectErrors(root: EmbedElement): ComponentEmbedError[] {
    const errors: ComponentEmbedError[] = [];
    const collector = collectInto(errors);
    try {
        const payload = buildPayload(root, collector);
        // the counts would miss a component that failed to build
        if (errors.length === 0) checkComponentLimits(payload.component, collector);
    } catch (error) {
        errors.push(asEmbedError(error));
    }
    return errors;
}

function asEmbedError(error: unknown): ComponentEmbedError {
    if (error instanceof ComponentEmbedError) return error;
    return new ComponentEmbedError('ReadFailed', `Reading the component tree threw: ${messageOf(error)}.`, {
        cause: error
    });
}

// every props cast in this file comes after a check of element.type, here or in childrenOf
function buildPayload(root: EmbedElement, collector: Collector): ComponentEmbedPayload {
    const [container, ...rest] = place(root, []);
    if (rest.length > 0) {
        throw new ComponentEmbedError(
            'InvalidStructure',
            `The root has ${String(rest.length + 1)} elements. Put all of the components in one <Container> and pass only that.`
        );
    }
    if (container?.element.type !== Container) {
        const found = container ? `<${nameOf(container.element.type)}>` : 'nothing';
        throw new ComponentEmbedError('InvalidStructure', `The root has to be a <Container>, got ${found}.`, {
            path: container?.path ?? []
        });
    }

    return { component: toContainer(container.element.props as ContainerProps, container.path, collector) };
}

function toContainer(
    { accentColor, spoiler, children }: ContainerProps,
    path: Path,
    collector: Collector
): APIContainerComponent {
    if (
        accentColor !== undefined &&
        !(Number.isSafeInteger(accentColor) && accentColor >= 0 && accentColor <= MAX_ACCENT_COLOR)
    ) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `accentColor must be a whole number from 0 to 0xFFFFFF (like 0x5865f2), got ${describeValue(accentColor)}.`,
            { path }
        );
    }
    checkType('The <Container> spoiler', spoiler, 'boolean', path);

    return {
        type: TYPE.Container,
        ...(accentColor !== undefined && { accent_color: accentColor }),
        ...(spoiler !== undefined && { spoiler }),
        components: collector.map(placeComponents('Container', children, path), (child) =>
            child.element.type === Collapsible
                ? toCollapsible(child.element.props as CollapsibleProps, child.path, collector)
                : toLayoutChild(child, 'Container', collector)
        )
    };
}

type LayoutParent = keyof typeof CHILD_KINDS;

function placeComponents(parent: LayoutParent, children: EmbedNode, path: Path): Placed[] {
    const placed = place(children, path);
    if (placed.length === 0) {
        throw new ComponentEmbedError('InvalidStructure', `<${parent}> needs at least one component.`, { path });
    }
    return placed;
}

function toCollapsible({ children }: CollapsibleProps, path: Path, collector: Collector): APICollapsibleComponent {
    return {
        type: TYPE.Collapsible,
        items: collector.map(
            childrenOf(Collapsible, path, children, [CollapsibleItem], MAX_COLLAPSIBLE_ITEMS),
            (item) => toCollapsibleItem(item.element.props as CollapsibleItemProps, item.path, collector)
        )
    };
}

function toCollapsibleItem(
    { label, description, expanded, children }: CollapsibleItemProps,
    path: Path,
    collector: Collector
): APICollapsibleItem {
    checkLabel('CollapsibleItem', label, MAX_COLLAPSIBLE_LABEL_LENGTH, path);
    checkOptionalText('The <CollapsibleItem> description', description, MAX_ITEM_DESCRIPTION_LENGTH, path);
    checkType('The <CollapsibleItem> expanded', expanded, 'boolean', path);

    return {
        label,
        ...(description !== undefined && { description }),
        ...(expanded !== undefined && { expanded }),
        components: collector.map(placeComponents('CollapsibleItem', children, path), (child) =>
            toLayoutChild(child, 'CollapsibleItem', collector)
        )
    };
}

function toLayoutChild(
    { element, path }: Placed,
    parent: LayoutParent,
    collector: Collector
): APIComponentInCollapsibleItem {
    switch (element.type) {
        case TextDisplay: {
            return toTextDisplay(element.props as TextDisplayProps, path);
        }
        case Section: {
            return toSection(element.props as SectionProps, path, collector);
        }
        case MediaGallery: {
            return toMediaGallery(element.props as MediaGalleryProps, path, collector);
        }
        case Separator: {
            return toSeparator(element.props as SeparatorProps, path);
        }
        case ActionRow: {
            return toActionRow(element.props as ActionRowProps, path, collector);
        }
        default: {
            const name = nameOf(element.type);
            const hint = PLACEMENT_HINT.get(element.type);
            const allowed = joinList(
                CHILD_KINDS[parent].map((kind) => `<${nameOf(kind)}>`),
                'or'
            );
            throw new ComponentEmbedError(
                'InvalidStructure',
                hint
                    ? `<${name}> can't go straight inside a <${parent}>. ${hint}.`
                    : `<${name}> can't go inside a <${parent}>. Use a ${allowed}.`,
                { path }
            );
        }
    }
}

function toTextDisplay({ children }: TextDisplayProps, path: Path): APITextDisplayComponent {
    const parts = ([children] as unknown[])
        .flat(Infinity)
        .filter((part) => part !== null && part !== undefined && typeof part !== 'boolean');

    const element = parts.find((part) => isElement(part));
    if (element) {
        rejectVueVNode(element, path);
        throw new ComponentEmbedError(
            'InvalidStructure',
            `<TextDisplay> only takes text. Write Discord markdown like **bold** in place of <${nameOf(element.type)}>.`,
            { path }
        );
    }

    const stray = parts.find((part) => typeof part !== 'string' && typeof part !== 'number');
    if (stray !== undefined) {
        throw new ComponentEmbedError(
            'InvalidProp',
            `<TextDisplay> only takes strings and numbers, got ${describeValue(stray)}.`,
            { path }
        );
    }

    const content = parts.join('');
    if (content === '') {
        throw new ComponentEmbedError('InvalidStructure', 'A <TextDisplay> is empty. Give it some text or remove it.', {
            path
        });
    }

    return { type: TYPE.TextDisplay, content };
}

function toSection({ accessory, children }: SectionProps, path: Path, collector: Collector): APISectionComponent {
    return {
        type: TYPE.Section,
        components: collector.map(childrenOf(Section, path, children, [TextDisplay], MAX_SECTION_TEXTS), (text) =>
            toTextDisplay(text.element.props as TextDisplayProps, text.path)
        ),
        accessory: toSectionAccessory(accessory, path, collector)
    };
}

function toSectionAccessory(
    accessory: EmbedNode,
    sectionPath: Path,
    collector: Collector
): APISectionComponent['accessory'] {
    const accessories = '<Thumbnail>, <LinkButton>, or <OverflowMenu>';
    const [placed, ...rest] = place(accessory, sectionPath);
    if (!placed || rest.length > 0) {
        const found = placed ? String(rest.length + 1) : 'none';
        throw new ComponentEmbedError(
            'InvalidStructure',
            `A <Section> needs exactly one accessory, a ${accessories}, got ${found}.`,
            { path: sectionPath }
        );
    }

    const { element, path } = placed;
    if (element.type === Thumbnail) return toThumbnail(element.props as ThumbnailProps, path);
    if (ROW_KINDS.includes(element.type)) return toRowChild(placed, collector);

    throw new ComponentEmbedError(
        'InvalidStructure',
        `A <Section> accessory must be a ${accessories}, got <${nameOf(element.type)}>.`,
        { path }
    );
}

function toSeparator({ divider, spacing }: SeparatorProps, path: Path): APISeparatorComponent {
    checkType('The <Separator> divider', divider, 'boolean', path);
    checkOneOf('The <Separator> spacing', spacing, SPACING, path);

    return {
        type: TYPE.Separator,
        ...(divider !== undefined && { divider }),
        ...(spacing !== undefined && { spacing: SPACING[spacing] })
    };
}

type RowChild = APIButtonComponentWithURL | APIOverflowMenuComponent;

function toActionRow({ children }: ActionRowProps, path: Path, collector: Collector): APIActionRowComponent<RowChild> {
    return {
        type: TYPE.ActionRow,
        components: collector.map(childrenOf(ActionRow, path, children, ROW_KINDS, MAX_ROW_COMPONENTS), (child) =>
            toRowChild(child, collector)
        )
    };
}

function toRowChild({ element, path }: Placed, collector: Collector): RowChild {
    return element.type === LinkButton
        ? toLinkButton(element.props as LinkButtonProps, path)
        : toOverflowMenu(element.props as OverflowMenuProps, path, collector);
}
