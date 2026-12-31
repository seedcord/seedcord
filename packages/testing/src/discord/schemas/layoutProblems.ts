import { ButtonStyle, ComponentType, MenuActionItemStyle } from 'discord-api-types/v10';
import { sumBy } from 'es-toolkit';

import { isSelectMenu, walkComponents } from '#src/discord/components';
import { isUnicodeEmoji } from '#src/discord/emojis';
import { countCharacters, tooHigh, tooLong, tooLow, tooShort } from '#src/discord/limits';

import { broken, LINK_SCHEMES, outsideLimit, required, schemeProblems } from './problems';

import type { AnyComponent, MessageComponent, ModalComponent } from '#src/discord/components';
import type { Broken } from './problems';
import type {
    APIButtonComponent,
    APIMenuActionItemComponent,
    APIOverflowMenuComponent,
    APIStringSelectComponent
} from 'discord-api-types/v10';

type Path = readonly string[];

const MAX_COMPONENTS = 40;
const MAX_TEXT_DISPLAY_CHARACTERS = 4000;
const MAX_ROWS = 5;
const ROW_WIDTH = 5;
const MAX_OVERFLOW_ITEMS = 8;
const MAX_MODAL_COMPONENTS = 5;
const LINK_STYLES = {
    [ComponentType.Button]: ButtonStyle.Link,
    [ComponentType.MenuActionItem]: MenuActionItemStyle.Link
} as const;

// the paths of everything that needs the v2 flag. Discord accepts only rows of buttons and select menus without it
export function* componentsV2In(components: readonly MessageComponent[]): Generator<Path> {
    for (const [index, component] of components.entries()) {
        const path = ['components', String(index)];
        if (component.type !== ComponentType.ActionRow) {
            yield path;
            continue;
        }
        for (const [place, child] of component.components.entries()) {
            if (child.type !== ComponentType.Button && !isSelectMenu(child))
                yield [...path, 'components', String(place)];
        }
    }
}

export function* layoutProblems(components: readonly MessageComponent[], v2: boolean): Broken {
    yield* prepareComponents(components);
    const placed = [...walkComponents(components)];
    if (placed.length > MAX_COMPONENTS) {
        yield broken(
            ['components'],
            'COMPONENT_MAX_TOTAL_COMPONENTS_EXCEEDED',
            `The total number of components cannot exceed ${String(MAX_COMPONENTS)}.`
        );
    }
    const text = sumBy(placed, ({ component }) =>
        component.type === ComponentType.TextDisplay ? countCharacters(component.content) : 0
    );
    if (text > MAX_TEXT_DISPLAY_CHARACTERS) {
        yield broken(
            ['components'],
            'COMPONENT_DISPLAYABLE_TEXT_SIZE_EXCEEDED',
            `The total displayable text size exceeds the maximum size of ${String(MAX_TEXT_DISPLAY_CHARACTERS)}.`
        );
    }
    if (!v2) {
        if (components.length > MAX_ROWS) yield outsideLimit(['components'], tooLong(MAX_ROWS));
        for (const path of componentsV2In(components)) {
            yield broken(path, 'UNION_TYPE_CHOICES', 'Value of field "type" must be one of (1,).');
        }
    }

    for (const { component, path } of placed) {
        if (component.type === ComponentType.ActionRow) yield* rowProblems(component.components, path);
        if (component.type === ComponentType.OverflowMenu) yield* overflowProblems(component, path);
        if (component.type === ComponentType.Button || component.type === ComponentType.MenuActionItem) {
            yield* buttonProblems(component, path);
        }
        yield* selectProblems(component, path);
    }
}

export function* modalProblems(components: readonly ModalComponent[]): Broken {
    if (components.length > MAX_MODAL_COMPONENTS) {
        const message = `Must be between 1 and ${String(MAX_MODAL_COMPONENTS)} in length.`;
        yield broken(['components'], 'BASE_TYPE_BAD_LENGTH', message);
    }
    yield* prepareComponents(components);
    for (const { component, path } of walkComponents(components)) {
        yield* selectProblems(component, path);
        if ('disabled' in component && component.disabled) {
            yield broken([...path, 'disabled'], 'MODAL_COMPONENT_DISABLED', 'Modal components cannot be disabled');
        }
        // https://docs.discord.com/developers/components/reference#string-select
        if (!('min_values' in component) || component.min_values !== 0 || component.required === false) continue;
        const { code, message } = tooLow(1);
        yield broken([...path, 'min_values'], code, `${message} Set required to false to allow 0.`);
    }
}

function* rowProblems(children: readonly AnyComponent[], path: Path): Broken {
    let width = 0;
    for (const [index, child] of children.entries()) {
        width += isSelectMenu(child) ? ROW_WIDTH : 1;
        if (width <= ROW_WIDTH) continue;
        yield broken(
            [...path, 'components', String(index)],
            'COMPONENT_LAYOUT_WIDTH_EXCEEDED',
            'The specified component exceeds the maximum width'
        );
        return;
    }
}

function* overflowProblems({ groups }: APIOverflowMenuComponent, path: Path): Broken {
    if (sumBy(groups, ({ components }) => components.length) <= MAX_OVERFLOW_ITEMS) return;
    yield broken(
        [...path, 'groups'],
        'COMPONENT_MAX_TOTAL_COMPONENTS_EXCEEDED',
        `The total number of components cannot exceed ${String(MAX_OVERFLOW_ITEMS)}.`
    );
}

function* buttonProblems(button: APIButtonComponent | APIMenuActionItemComponent, path: Path): Broken {
    const { label, emoji, sku_id: sku }: ButtonFields = button;
    if (!label && !emoji && !sku) yield required([...path, 'label']);
    if (emoji && !emoji.id && !isUnicodeEmoji(emoji.name ?? '')) {
        yield broken([...path, 'emoji', 'name'], 'COMPONENT_INVALID_EMOJI', 'Invalid emoji');
    }
    if (button.type === ComponentType.Button) yield* premiumProblems(button, path);
    yield* customIdProblems(button, path);
}

function* customIdProblems(button: APIButtonComponent | APIMenuActionItemComponent, path: Path): Broken {
    const { custom_id: customId, url }: ButtonFields = button;
    if (customId && url) {
        for (const key of ['custom_id', 'url']) {
            yield broken(
                [...path, key],
                'COMPONENT_CUSTOM_ID_URL_MUTUALLY_EXCLUSIVE',
                'A custom id and url cannot both be specified'
            );
        }
        return;
    }
    if (button.type === ComponentType.Button && button.style === ButtonStyle.Premium) return;
    if (button.style === LINK_STYLES[button.type]) {
        if (!url) yield broken([...path, 'url'], 'COMPONENT_URL_REQUIRED', 'A url is required');
        yield* schemeProblems(url, [...path, 'url'], LINK_SCHEMES);
    } else if (!customId) {
        yield broken([...path, 'custom_id'], 'COMPONENT_CUSTOM_ID_REQUIRED', 'A custom id is required');
    }
}

function* premiumProblems(button: APIButtonComponent, path: Path): Broken {
    const { label, emoji, custom_id: customId, sku_id: sku }: ButtonFields = button;
    const isPremium = button.style === ButtonStyle.Premium;
    if (isPremium && !sku) {
        yield broken([...path, 'sku_id'], 'BUTTON_COMPONENT_SKU_ID_REQUIRED', 'A premium button needs a sku id');
    }
    if (!sku) return;
    if (label) {
        yield broken(
            [...path, 'label'],
            'BUTTON_COMPONENT_SKU_ID_LABEL_MUTUALLY_EXCLUSIVE',
            'A sku id and label cannot both be specified'
        );
    }
    if (emoji) {
        yield broken(
            [...path, 'emoji'],
            'BUTTON_COMPONENT_SKU_ID_EMOJI_MUTUALLY_EXCLUSIVE',
            'A sku id and emoji cannot both be specified'
        );
    }
    if (!isPremium) {
        yield broken(
            [...path, 'sku_id'],
            'BUTTON_COMPONENT_PREMIUM_REQUIRED',
            'Only a button with the premium style can have a sku id'
        );
    }
    if (customId) {
        yield broken(
            [...path, 'custom_id'],
            'BUTTON_COMPONENT_CUSTOM_ID_SKU_MUTUALLY_EXCLUSIVE',
            'A custom id and sku id cannot both be specified'
        );
    }
}

// a bot can send a field that discord-api-types doesn't list for the button's style
interface ButtonFields {
    readonly label?: string;
    readonly emoji?: { readonly id?: string | null; readonly name?: string | null };
    readonly custom_id?: string;
    readonly url?: string;
    readonly sku_id?: string;
}

function* selectProblems(component: AnyComponent, path: Path): Broken {
    if (component.type === ComponentType.StringSelect) {
        yield* optionProblems(component, path);
        const defaults = component.options.filter((option) => option.default);
        yield* defaultProblems(defaults, component.max_values, [...path, 'options']);
    } else if ('default_values' in component) {
        yield* defaultProblems(component.default_values, component.max_values, [...path, 'default_values']);
    }
}

function* defaultProblems(defaults: readonly unknown[], max = 1, path: Path): Broken {
    if (defaults.length <= max) return;
    yield broken(
        path,
        'COMPONENT_TOO_MANY_DEFAULT_VALUES',
        'The specified number of default values exceeds the specified maximum values'
    );
}

function* optionProblems(menu: APIStringSelectComponent, path: Path): Broken {
    const { options, min_values: min, max_values: max } = menu;
    const most = max ?? 1;
    const seen = new Set<string>();
    for (const [index, { value }] of options.entries()) {
        if (seen.has(value)) {
            yield broken(
                [...path, 'options', String(index)],
                'COMPONENT_OPTION_VALUE_DUPLICATED',
                'The specified option value is already used'
            );
        }
        seen.add(value);
    }
    if (most > options.length) yield outsideLimit([...path, 'options'], tooShort(most));
    if ((min ?? 1) > most) yield outsideLimit([...path, 'min_values'], tooHigh(most));
}

// Discord's request schema accepts null for fields that discord-api-types models as absent.
function omitNullFields(component: object): void {
    if ('custom_id' in component && component.custom_id === null) delete component.custom_id;
    if ('default_values' in component && component.default_values === null) delete component.default_values;
}

function* prepareComponents(components: readonly AnyComponent[]): Broken {
    const customIds = new Set<string>();
    const ids = new Set<number>();
    for (const { component, path } of walkComponents(components)) {
        omitNullFields(component);
        if (component.id) {
            if (ids.has(component.id)) {
                yield broken([...path, 'id'], 'COMPONENT_ID_DUPLICATED', 'Component id cannot be duplicated');
            }
            ids.add(component.id);
        }
        if (!('custom_id' in component)) continue;
        if (customIds.has(component.custom_id)) {
            yield broken(
                [...path, 'custom_id'],
                'COMPONENT_CUSTOM_ID_DUPLICATED',
                'Component custom id cannot be duplicated'
            );
        }
        customIds.add(component.custom_id);
    }
}
