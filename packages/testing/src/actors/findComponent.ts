import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { partition } from 'es-toolkit/array/partition';

import { isSelectMenu, walkComponents } from '#src/discord/components';

import { componentProblem } from './componentProblem';
import { isTextOrHas, wrongArgument } from './wrongArgument';

import type { AnyComponent } from '#src/discord/components';
import type { MessageState } from '#src/discord/state';
import type { APIMessage, APIMessageComponent, APISelectMenuComponent, ComponentType } from 'discord-api-types/v10';
import type { ExcludeStrict, ExtractStrict } from 'type-fest';

/** A `CustomId`. Its `owns()` returns whether it encoded a component's custom id. */
interface CustomIdLike {
    readonly prefix: string;
    owns(wire: string): boolean;
}

/** Which component to use: what a person reads on it, its custom id, or the `CustomId` that encoded it. */
export type ComponentTarget = string | CustomIdLike;

type Usable = ExtractStrict<APIMessageComponent, { custom_id: string }>;
type Menu = APISelectMenuComponent;
type Button = ExcludeStrict<Usable, Menu>;
type Shown = Usable | ExtractStrict<APIMessageComponent, { url: string } | { sku_id: string }>;
type ShownIn = Pick<APIMessage, 'components'>;

/**
 * Something on a message that a person can use: a button, a select menu, or an item in an overflow menu. The message's
 * other components, like its containers and images, are in `message.data.components`.
 */
export interface TestComponent {
    readonly type: ComponentType;
    /** The text on it. For a select menu, that's the placeholder. */
    readonly label: string | undefined;
    /** Its custom id. A link doesn't have one. */
    readonly customId: string | undefined;
    /** The url of a link button, or of a link in an overflow menu. It's `undefined` for every other component. */
    readonly url: string | undefined;
    readonly disabled: boolean;
    /** The component as Discord's API returns it, for anything else, like a button's style or a menu's options. */
    readonly data: Readonly<Shown>;
}

export function findButton({ data }: MessageState, target: ComponentTarget): Button {
    requireTarget(target);
    const { buttons, menus } = usableIn(data);
    const link = shownIn(data).find((button) => 'url' in button && textOn(button) === target);
    if (link && !buttons.some((button) => isMatch(button, target))) {
        const reason =
            "It's a link. Discord opens it and doesn't tell the bot. If it's a page of your bot, open it with visit(url).";
        throw componentProblem(`"${String(textOn(link))}"`, reason);
    }
    const otherKindHint = "It's a select menu. Use select().";
    return pick(buttons, target, { kind: 'button', otherKind: menus, otherKindHint });
}

export function findMenu({ data }: MessageState, target: ComponentTarget): Menu {
    requireTarget(target);
    const { buttons, menus } = usableIn(data);
    const otherKindHint = "It's a button. Use click().";
    return pick(menus, target, { kind: 'select menu', otherKind: buttons, otherKindHint });
}

function requireTarget(target: ComponentTarget): void {
    if (isTextOrHas('owns', target)) return;
    throw wrongArgument('second', "the text on the component, its custom id, or your bot's CustomId for it", target);
}

function usableIn(message: ShownIn): { buttons: Button[]; menus: Menu[] } {
    const usable = shownIn(message).filter((component): component is Usable => 'custom_id' in component);
    const [menus, buttons] = partition(usable, isSelectMenu);
    return { buttons, menus };
}

function shownIn({ components = [] }: ShownIn): Shown[] {
    return walkComponents(components)
        .map(({ component }) => component)
        .filter(isShown)
        .toArray();
}

function isShown(component: AnyComponent): component is Shown {
    return 'custom_id' in component || 'url' in component || 'sku_id' in component;
}

function isMatch(component: Button | Menu, target: ComponentTarget): boolean {
    if (typeof target !== 'string') return target.owns(component.custom_id);
    return component.custom_id === target || textOn(component) === target;
}

interface Wanted {
    readonly kind: 'button' | 'select menu';
    readonly otherKind: readonly (Button | Menu)[];
    readonly otherKindHint: string;
}

function pick<Component extends Button | Menu>(
    components: readonly Component[],
    target: ComponentTarget,
    { kind, otherKind, otherKindHint }: Wanted
): Component {
    const found = components.filter((component) => isMatch(component, target));
    const wanted = `The ${kind} "${typeof target === 'string' ? target : target.prefix}"`;
    const [first] = found;
    if (!first) {
        const other = otherKind.find((component) => isMatch(component, target));
        if (other) throw componentProblem(describe(other), otherKindHint);
        const present = components.map((component) => `"${textOn(component) ?? component.custom_id}"`);
        throw new SeedcordError(SeedcordErrorCode.TestingComponentMissing, [wanted, 'the message', present]);
    }
    if (found.length > 1) {
        const matches = found.map((component) => `${describe(component)} with the id "${component.custom_id}"`);
        const reason = `${String(found.length)} of them match: ${matches.join(', ')}. Pass a label or an id that only one of them has. A CustomId's encode() returns the id for the values that you pass it.`;
        throw componentProblem(`the ${kind}`, reason);
    }
    if (first.disabled) throw componentProblem(describe(first), "It's disabled.");
    return first;
}

export function componentsOf(message: ShownIn): TestComponent[] {
    return shownIn(message).map((component) => ({
        type: component.type,
        label: textOn(component),
        customId: 'custom_id' in component ? component.custom_id : undefined,
        url: 'url' in component ? component.url : undefined,
        disabled: component.disabled ?? false,
        data: component
    }));
}

function textOn(component: Shown): string | undefined {
    if ('label' in component || 'emoji' in component) return component.label ?? component.emoji?.name;
    return 'placeholder' in component ? component.placeholder : undefined;
}

export function describe(component: Button | Menu): string {
    return `"${textOn(component) ?? component.custom_id}"`;
}
