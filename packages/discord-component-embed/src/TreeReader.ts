import { checkLabel, checkOneOf, checkOptionalText, checkType, describeValue, joinList } from './checks';
import { ComponentEmbedError } from './ComponentEmbedError';
import {
    ActionRow,
    Collapsible,
    CollapsibleItem,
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
import {
    MAX_ACCENT_COLOR,
    MAX_COLLAPSIBLE_ITEMS,
    MAX_COLLAPSIBLE_LABEL_LENGTH,
    MAX_ITEM_DESCRIPTION_LENGTH,
    MAX_ITEMS_PER_GALLERY,
    MAX_LABEL_LENGTH,
    MAX_MENU_ITEMS,
    MAX_ROW_COMPONENTS,
    MAX_SECTION_TEXTS
} from './limits';
import { toLinkButton } from './toLinkButton';
import { toLinkMenuItem } from './toLinkMenuItem';
import { toMedia, toThumbnail } from './toThumbnail';
import { childrenOf, isElement, nameOf, place, rejectVueVNode } from './tree';
import { SPACING, TYPE } from './wire';

import type { Collector } from './collector';
import type {
    ActionRowProps,
    CollapsibleItemProps,
    CollapsibleProps,
    ContainerProps,
    LinkButtonProps,
    LinkMenuItemProps,
    MediaGalleryProps,
    MediaProps,
    OverflowMenuGroupProps,
    OverflowMenuProps,
    SectionProps,
    SeparatorProps,
    TextDisplayProps,
    ThumbnailProps
} from './components';
import type { EmbedNode } from './element';
import type { Path, Placed } from './tree';
import type {
    APIActionRowComponent,
    APIButtonComponentWithURL,
    APICollapsibleComponent,
    APICollapsibleItem,
    APIComponentInCollapsibleItem,
    APIComponentInContainer,
    APIContainerComponent,
    APIMediaGalleryComponent,
    APIOverflowMenuComponent,
    APIOverflowMenuGroup,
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

type Build<Out> = (placed: Placed) => Out;
type Builders<Out> = ReadonlyMap<unknown, Build<Out>>;
type Accessory = APISectionComponent['accessory'];
type RowChild = APIButtonComponentWithURL | APIOverflowMenuComponent;

// the props casts below are safe because a builder map lookup or childrenOf() has already checked element.type
export class TreeReader {
    private readonly accessoryBuilders: Builders<Accessory> = new Map<unknown, Build<Accessory>>([
        [Thumbnail, ({ element, path }) => toThumbnail(element.props as ThumbnailProps, path)],
        ...ROW_KINDS.map((kind): [unknown, Build<Accessory>] => [kind, (placed) => this.rowChild(placed)])
    ]);

    private readonly layoutBuilders: Builders<APIComponentInCollapsibleItem> = new Map<
        unknown,
        Build<APIComponentInCollapsibleItem>
    >([
        [TextDisplay, ({ element, path }) => toTextDisplay(element.props as TextDisplayProps, path)],
        [Section, ({ element, path }) => this.section(element.props as SectionProps, path)],
        [MediaGallery, ({ element, path }) => this.mediaGallery(element.props as MediaGalleryProps, path)],
        [Separator, ({ element, path }) => toSeparator(element.props as SeparatorProps, path)],
        [ActionRow, ({ element, path }) => this.actionRow(element.props as ActionRowProps, path)]
    ]);

    private readonly containerBuilders: Builders<APIComponentInContainer> = new Map<
        unknown,
        Build<APIComponentInContainer>
    >([
        ...this.layoutBuilders,
        [Collapsible, ({ element, path }) => this.collapsible(element.props as CollapsibleProps, path)]
    ]);

    constructor(private readonly collector: Collector) {}

    public container({ accentColor, spoiler, children }: ContainerProps, path: Path): APIContainerComponent {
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
            components: this.layout('Container', this.containerBuilders, children, path)
        };
    }

    private layout<Out>(parent: string, builders: Builders<Out>, children: EmbedNode, path: Path): Out[] {
        const placed = place(children, path);
        if (placed.length === 0) {
            throw new ComponentEmbedError('InvalidStructure', `<${parent}> needs at least one component.`, { path });
        }
        return this.collector.map(placed, (child) => {
            const build = builders.get(child.element.type);
            if (build) return build(child);

            const name = nameOf(child.element.type);
            const hint = PLACEMENT_HINT.get(child.element.type);
            throw new ComponentEmbedError(
                'InvalidStructure',
                hint
                    ? `<${name}> can't go straight inside a <${parent}>. ${hint}.`
                    : `<${name}> can't go inside a <${parent}>. Use a ${kindNames(builders)}.`,
                { path: child.path }
            );
        });
    }

    private collapsible({ children }: CollapsibleProps, path: Path): APICollapsibleComponent {
        return {
            type: TYPE.Collapsible,
            items: this.collector.map(
                childrenOf(Collapsible, path, children, [CollapsibleItem], MAX_COLLAPSIBLE_ITEMS),
                (item) => this.collapsibleItem(item.element.props as CollapsibleItemProps, item.path)
            )
        };
    }

    private collapsibleItem(
        { label, description, expanded, children }: CollapsibleItemProps,
        path: Path
    ): APICollapsibleItem {
        checkLabel('CollapsibleItem', label, MAX_COLLAPSIBLE_LABEL_LENGTH, path);
        checkOptionalText('The <CollapsibleItem> description', description, MAX_ITEM_DESCRIPTION_LENGTH, path);
        checkType('The <CollapsibleItem> expanded', expanded, 'boolean', path);

        return {
            label,
            ...(description !== undefined && { description }),
            ...(expanded !== undefined && { expanded }),
            components: this.layout('CollapsibleItem', this.layoutBuilders, children, path)
        };
    }

    private section({ accessory, children }: SectionProps, path: Path): APISectionComponent {
        return {
            type: TYPE.Section,
            components: this.collector.map(
                childrenOf(Section, path, children, [TextDisplay], MAX_SECTION_TEXTS),
                (text) => toTextDisplay(text.element.props as TextDisplayProps, text.path)
            ),
            accessory: this.accessory(accessory, path)
        };
    }

    private accessory(accessory: EmbedNode, sectionPath: Path): Accessory {
        const accessories = kindNames(this.accessoryBuilders);
        const [placed, ...rest] = place(accessory, sectionPath);
        if (!placed || rest.length > 0) {
            const found = placed ? String(rest.length + 1) : 'none';
            throw new ComponentEmbedError(
                'InvalidStructure',
                `A <Section> needs exactly one accessory (a ${accessories}), got ${found}.`,
                { path: sectionPath }
            );
        }

        const build = this.accessoryBuilders.get(placed.element.type);
        if (build) return build(placed);

        throw new ComponentEmbedError(
            'InvalidStructure',
            `A <Section> accessory must be a ${accessories}, got <${nameOf(placed.element.type)}>.`,
            { path: placed.path }
        );
    }

    private mediaGallery({ children }: MediaGalleryProps, path: Path): APIMediaGalleryComponent {
        return {
            type: TYPE.MediaGallery,
            items: this.collector.map(
                childrenOf(MediaGallery, path, children, [MediaGalleryItem], MAX_ITEMS_PER_GALLERY),
                (item) => toMedia(item.element.props as MediaProps, item.path)
            )
        };
    }

    private actionRow({ children }: ActionRowProps, path: Path): APIActionRowComponent<RowChild> {
        return {
            type: TYPE.ActionRow,
            components: this.collector.map(
                childrenOf(ActionRow, path, children, ROW_KINDS, MAX_ROW_COMPONENTS),
                (child) => this.rowChild(child)
            )
        };
    }

    private rowChild({ element, path }: Placed): RowChild {
        return element.type === LinkButton
            ? toLinkButton(element.props as LinkButtonProps, path)
            : this.overflowMenu(element.props as OverflowMenuProps, path);
    }

    private overflowMenu({ children }: OverflowMenuProps, path: Path): APIOverflowMenuComponent {
        const placed = childrenOf(OverflowMenu, path, children, [LinkMenuItem, OverflowMenuGroup], MAX_MENU_ITEMS);
        const groupCount = placed.filter(({ element }) => element.type === OverflowMenuGroup).length;
        if (groupCount === 0) {
            return { type: TYPE.OverflowMenu, groups: [{ components: this.menuItems(placed) }] };
        }
        if (groupCount < placed.length) {
            throw new ComponentEmbedError(
                'InvalidStructure',
                "<OverflowMenu> can't mix <LinkMenuItem> and <OverflowMenuGroup> children. Wrap the loose <LinkMenuItem>s in an <OverflowMenuGroup>.",
                { path }
            );
        }

        const groups = this.collector.map(placed, (group) =>
            this.overflowMenuGroup(group.element.props as OverflowMenuGroupProps, group.path)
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

    private overflowMenuGroup({ label, children }: OverflowMenuGroupProps, path: Path): APIOverflowMenuGroup {
        checkOptionalText('The <OverflowMenuGroup> label', label, MAX_LABEL_LENGTH, path);
        return {
            ...(label !== undefined && { label }),
            components: this.menuItems(childrenOf(OverflowMenuGroup, path, children, [LinkMenuItem], MAX_MENU_ITEMS))
        };
    }

    private menuItems(items: Placed[]): APIOverflowMenuGroup['components'] {
        return this.collector.map(items, ({ element, path }) =>
            toLinkMenuItem(element.props as LinkMenuItemProps, path)
        );
    }
}

function kindNames(builders: Builders<unknown>): string {
    return joinList(
        [...builders.keys()].map((kind) => `<${nameOf(kind)}>`),
        'or'
    );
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

function toSeparator({ divider, spacing }: SeparatorProps, path: Path): APISeparatorComponent {
    checkType('The <Separator> divider', divider, 'boolean', path);
    checkOneOf('The <Separator> spacing', spacing, SPACING, path);

    return {
        type: TYPE.Separator,
        ...(divider !== undefined && { divider }),
        ...(spacing !== undefined && { spacing: SPACING[spacing] })
    };
}
