import { ComponentType, MenuActionItemStyle, SeparatorSpacingSize } from 'discord-api-types/v10';
import defaults from 'es-toolkit/compat/defaults';
import isObject from 'es-toolkit/compat/isObject';

import type {
    APIMessage,
    APIMessageComponent,
    APIModalComponent,
    APIModalInteractionResponseCallbackData,
    APISelectMenuComponent
} from 'discord-api-types/v10';

export type MessageComponent = NonNullable<APIMessage['components']>[number];
export type ModalComponent = APIModalInteractionResponseCallbackData['components'][number];
export type AnyComponent = APIMessageComponent | APIModalComponent | ModalComponent;

type Path = readonly string[];

interface PlacedObject {
    readonly value: object;
    readonly path: Path;
}

interface PlacedComponent {
    readonly component: AnyComponent;
    readonly path: Path;
}

const SELECT_MENUS: Record<APISelectMenuComponent['type'], true> = {
    [ComponentType.StringSelect]: true,
    [ComponentType.UserSelect]: true,
    [ComponentType.RoleSelect]: true,
    [ComponentType.MentionableSelect]: true,
    [ComponentType.ChannelSelect]: true
};

export function isSelectMenu(component: AnyComponent): component is APISelectMenuComponent {
    return component.type in SELECT_MENUS;
}

export function* walkComponents(components: readonly AnyComponent[]): Generator<PlacedComponent> {
    for (const { value, path } of objectsIn(components)) {
        if (isComponent(value)) yield { component: value, path };
    }
}

export function hasUsable(components: readonly AnyComponent[]): boolean {
    return walkComponents(components).some(
        ({ component }) => 'custom_id' in component && !('disabled' in component && component.disabled)
    );
}

export function componentText(components: readonly AnyComponent[]): string[] {
    return [...walkComponents(components)].flatMap(({ component }) => {
        if (component.type === ComponentType.TextDisplay) return component.content;
        return [];
    });
}

// reads every field because a new kind of component can have its children in a field with another name
export function* objectsIn(value: object, path: Path = ['components']): Generator<PlacedObject> {
    for (const [key, inside] of Object.entries(value)) {
        if (!isObject(inside)) continue;
        const place = [...path, key];
        yield { value: inside, path: place };
        yield* objectsIn(inside, place);
    }
}

// the type of a select menu's default value is a string
function isComponent(value: object): value is AnyComponent {
    return 'type' in value && typeof value.type === 'number';
}

interface PlacedEmoji {
    readonly id: string;
    readonly path: Path;
}

export function* emojisIn(components: readonly AnyComponent[]): Generator<PlacedEmoji> {
    for (const { value, path } of objectsIn(components)) {
        if (path.at(-1) !== 'emoji' || !('id' in value)) continue;
        if (typeof value.id === 'string') yield { id: value.id, path };
    }
}

const ONE_VALUE = { min_values: 1, max_values: 1 };
const DEFAULTS: Partial<Record<ComponentType, object>> = {
    [ComponentType.Container]: { accent_color: null, spoiler: false },
    [ComponentType.File]: { spoiler: false },
    [ComponentType.Separator]: { divider: true, spacing: SeparatorSpacingSize.Small },
    [ComponentType.MenuActionItem]: { style: MenuActionItemStyle.Default }
};
const COLLAPSIBLE_ITEM = { description: null, expanded: false };

// adds what Discord adds to a component that the bot sent
export function filledIn<Component extends AnyComponent>(components: readonly Component[]): Component[] {
    const filled = structuredClone([...components]);
    const placed = [...walkComponents(filled)].map(({ component }) => component);
    for (const component of placed) {
        defaults(component, isSelectMenu(component) ? ONE_VALUE : DEFAULTS[component.type]);
        if (component.type === ComponentType.TextDisplay) component.content = component.content.trim();
        if (component.type === ComponentType.Collapsible) {
            for (const item of component.items) defaults(item, COLLAPSIBLE_ITEM);
        }
    }
    numberInPlace(placed);
    return filled;
}

// Discord numbers every component that the bot didn't number, and it treats 0 as unset
function numberInPlace(placed: readonly AnyComponent[]): void {
    const taken = new Set(placed.map(({ id }) => id));
    let next = 1;
    for (const component of placed) {
        if (component.id) continue;
        while (taken.has(next)) next += 1;
        taken.add(next);
        component.id = next;
    }
}
