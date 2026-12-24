import { checkLabel, checkOneOf, checkOptionalText, checkType, describeValue, joinList } from './checks';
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
import {
    MAX_ACCENT_COLOR,
    MAX_COLLAPSIBLE_ITEMS,
    MAX_COLLAPSIBLE_LABEL_LENGTH,
    MAX_ITEM_DESCRIPTION_LENGTH,
    MAX_ITEMS_PER_GALLERY,
    MAX_LABEL_LENGTH,
    MAX_MENU_ITEMS,
    MAX_ROW_COMPONENTS,
    MAX_SECTION_TEXTS,
    checkTotal
} from './limits';
import { toLinkButton } from './toLinkButton';
import { toLinkMenuItem } from './toLinkMenuItem';
import { toMedia, toThumbnail } from './toThumbnail';
import { isElement, nameOf, place, rejectVueVNode } from './tree';
import { SPACING, TYPE } from './wire';

import type { Collector } from './collector';
import type {
    ActionRowProps,
    CollapsibleItemProps,
    CollapsibleProps,
    ContainerProps,
    MediaGalleryProps,
    OverflowMenuGroupProps,
    OverflowMenuProps,
    SectionProps,
    SeparatorProps,
    TextDisplayProps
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
    APIMenuActionItemComponentWithURL,
    APIOverflowMenuComponent,
    APIOverflowMenuGroup,
    APISectionComponent,
    APISeparatorComponent,
    APITextDisplayComponent
} from 'discord-api-types/v10';

const IN_ROW_OR_ACCESSORY = 'Put it in an <ActionRow> or use it as a <Section> accessory';
const IN_MENU = 'Put it in an <OverflowMenu>';

const PLACEMENT_HINT = new Map<unknown, string>([
    [Thumbnail, 'Use it as a <Section> accessory'],
    [LinkButton, IN_ROW_OR_ACCESSORY],
    [MediaGalleryItem, 'Put it in a <MediaGallery>'],
    [OverflowMenu, IN_ROW_OR_ACCESSORY],
    [OverflowMenuGroup, IN_MENU],
    [LinkMenuItem, IN_MENU],
    [CollapsibleItem, 'Put it in a <Collapsible> straight inside the <Container>']
]);

type Build<Out> = (placed: Placed) => Out;
type Builders<Out> = ReadonlyMap<unknown, Build<Out>>;
type Accessory = APISectionComponent['accessory'];
type RowChild = APIButtonComponentWithURL | APIOverflowMenuComponent;
type MenuChild = { item: APIMenuActionItemComponentWithURL } | { group: APIOverflowMenuGroup };

function builder<Props, Out>(
    kind: (props: Props) => null,
    build: (props: Props, path: Path) => Out
): [unknown, Build<Out>] {
    // the cast is safe because each map lookup matches on element.type
    return [kind, ({ element, path }) => build(element.props as Props, path)];
}

const SECTION_TEXTS = new Map([builder(TextDisplay, toTextDisplay)]);
const GALLERY_ITEMS = new Map([builder(MediaGalleryItem, toMedia)]);
const MENU_ITEMS = new Map([builder(LinkMenuItem, toLinkMenuItem)]);

export class TreeReader {
    private readonly rowBuilders = new Map<unknown, Build<RowChild>>([
        builder(LinkButton, toLinkButton),
        builder(OverflowMenu, (props, path) => this.overflowMenu(props, path))
    ]);

    private readonly accessoryBuilders = new Map<unknown, Build<Accessory>>([
        builder(Thumbnail, toThumbnail),
        ...this.rowBuilders
    ]);

    private readonly layoutBuilders = new Map<unknown, Build<APIComponentInCollapsibleItem>>([
        builder(TextDisplay, toTextDisplay),
        builder(Section, (props, path) => this.section(props, path)),
        builder(MediaGallery, (props, path) => this.mediaGallery(props, path)),
        builder(Separator, toSeparator),
        builder(ActionRow, (props, path) => this.actionRow(props, path))
    ]);

    private readonly containerBuilders = new Map<unknown, Build<APIComponentInContainer>>([
        ...this.layoutBuilders,
        builder(Collapsible, (props, path) => this.collapsible(props, path))
    ]);

    private readonly collapsibleItems = new Map([
        builder(CollapsibleItem, (props, path) => this.collapsibleItem(props, path))
    ]);

    private readonly menuChildren = new Map<unknown, Build<MenuChild>>([
        builder(LinkMenuItem, (props, path) => ({ item: toLinkMenuItem(props, path) })),
        builder(OverflowMenuGroup, (props, path) => ({ group: this.overflowMenuGroup(props, path) }))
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
            components: this.layout(Container, this.containerBuilders, children, path)
        };
    }

    private layout<Out>(parent: unknown, builders: Builders<Out>, children: EmbedNode, path: Path): Out[] {
        const parentName = nameOf(parent);
        const placed = place(children, path);
        if (placed.length === 0) {
            throw new ComponentEmbedError('InvalidStructure', `<${parentName}> needs at least one component.`, {
                path
            });
        }
        return this.collector.map(placed, (child) => {
            const build = builders.get(child.element.type);
            if (build) return build(child);

            const name = nameOf(child.element.type);
            const hint = PLACEMENT_HINT.get(child.element.type);
            throw new ComponentEmbedError(
                'InvalidStructure',
                hint
                    ? `<${name}> can't go straight inside a <${parentName}>. ${hint}.`
                    : `<${name}> can't go inside a <${parentName}>. Use a ${kindNames(builders)}.`,
                { path: child.path }
            );
        });
    }

    private children<Out>(
        parent: unknown,
        builders: Builders<Out>,
        children: EmbedNode,
        max: number,
        path: Path
    ): Out[] {
        const matched: { placed: Placed; build: Build<Out> }[] = [];
        for (const placed of place(children, path)) {
            const build = builders.get(placed.element.type);
            if (!build) {
                throw new ComponentEmbedError(
                    'InvalidStructure',
                    `<${nameOf(parent)}> only takes ${kindNames(builders)} children, got <${nameOf(placed.element.type)}>.`,
                    { path: placed.path }
                );
            }
            matched.push({ placed, build });
        }

        if (matched.length === 0 || matched.length > max) {
            throw new ComponentEmbedError(
                'InvalidStructure',
                `<${nameOf(parent)}> needs 1 to ${String(max)} ${kindNames(builders)} children, got ${String(matched.length)}.`,
                { path }
            );
        }

        return this.collector.map(matched, ({ placed, build }) => build(placed));
    }

    private collapsible({ children }: CollapsibleProps, path: Path): APICollapsibleComponent {
        return {
            type: TYPE.Collapsible,
            items: this.children(Collapsible, this.collapsibleItems, children, MAX_COLLAPSIBLE_ITEMS, path)
        };
    }

    private collapsibleItem(
        { label, description, expanded, children }: CollapsibleItemProps,
        path: Path
    ): APICollapsibleItem {
        checkLabel('CollapsibleItem', label, MAX_COLLAPSIBLE_LABEL_LENGTH, path);
        checkOptionalText('CollapsibleItem', 'description', description, MAX_ITEM_DESCRIPTION_LENGTH, path);
        checkType('The <CollapsibleItem> expanded', expanded, 'boolean', path);

        return {
            label,
            ...(description !== undefined && { description }),
            ...(expanded !== undefined && { expanded }),
            components: this.layout(CollapsibleItem, this.layoutBuilders, children, path)
        };
    }

    private section({ accessory, children }: SectionProps, path: Path): APISectionComponent {
        return {
            type: TYPE.Section,
            components: this.children(Section, SECTION_TEXTS, children, MAX_SECTION_TEXTS, path),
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
            items: this.children(MediaGallery, GALLERY_ITEMS, children, MAX_ITEMS_PER_GALLERY, path)
        };
    }

    private actionRow({ children }: ActionRowProps, path: Path): APIActionRowComponent<RowChild> {
        return {
            type: TYPE.ActionRow,
            components: this.children(ActionRow, this.rowBuilders, children, MAX_ROW_COMPONENTS, path)
        };
    }

    private overflowMenu({ children }: OverflowMenuProps, path: Path): APIOverflowMenuComponent {
        const built = this.children(OverflowMenu, this.menuChildren, children, MAX_MENU_ITEMS, path);
        const items = built.flatMap((child) => ('item' in child ? [child.item] : []));
        if (items.length === built.length) return { type: TYPE.OverflowMenu, groups: [{ components: items }] };
        if (items.length > 0) {
            throw new ComponentEmbedError(
                'InvalidStructure',
                "<OverflowMenu> can't mix <LinkMenuItem> and <OverflowMenuGroup> children. Wrap the loose <LinkMenuItem>s in an <OverflowMenuGroup>.",
                { path }
            );
        }

        const groups = built.flatMap((child) => ('group' in child ? [child.group] : []));
        checkTotal({
            counts: groups.map((group) => group.components.length),
            max: MAX_MENU_ITEMS,
            holder: 'The <OverflowMenu> holds',
            items: '<LinkMenuItem>s across its groups',
            path
        });
        return { type: TYPE.OverflowMenu, groups };
    }

    private overflowMenuGroup({ label, children }: OverflowMenuGroupProps, path: Path): APIOverflowMenuGroup {
        checkOptionalText('OverflowMenuGroup', 'label', label, MAX_LABEL_LENGTH, path);
        return {
            ...(label !== undefined && { label }),
            components: this.children(OverflowMenuGroup, MENU_ITEMS, children, MAX_MENU_ITEMS, path)
        };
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
