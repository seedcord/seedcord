import { PREVIEW_EMOJI } from '@seedcord/ui/cards';
import { ComponentType } from 'discord-api-types/v10';

import type { ComponentEmbedPayload } from 'discord-component-embed';

type Card = ComponentEmbedPayload['component'];
type CardPart = Card['components'][number];

const EMOJI = /<:\w+:\d+> ?/g;
const MAX_TEXT = 50;
const HEX = 16;

function shortText(content: string): string {
    // a fence here would close the code block that shows this JSX
    if (content.startsWith('```')) return '...';

    const [first = '', ...more] = content.split('\n');
    // JSX text can't have a plain > in it
    const line = first.replaceAll(PREVIEW_EMOJI.caret, ' › ').replaceAll(EMOJI, '');
    return line.length > MAX_TEXT || more.length > 0 ? `${line.slice(0, MAX_TEXT).trim()}...` : line;
}

function element(name: string, attributes: string, children: readonly string[]): string {
    const body = children.join('\n').replaceAll(/^/gm, '  ');
    return `<${name}${attributes}>\n${body}\n</${name}>`;
}

function partJsx(part: CardPart): string {
    switch (part.type) {
        case ComponentType.TextDisplay: {
            return `<TextDisplay>${shortText(part.content)}</TextDisplay>`;
        }
        case ComponentType.Section: {
            return element('Section', ' accessory={menu}', part.components.map(partJsx));
        }
        case ComponentType.MediaGallery: {
            return '<MediaGallery>...</MediaGallery>';
        }
        case ComponentType.Collapsible: {
            const items = part.items.map(({ label, components }) =>
                element('CollapsibleItem', ` label="${label}"`, components.map(partJsx))
            );
            return element('Collapsible', '', items);
        }
        default: {
            throw new Error(`The card's own source can't show a component of type ${part.type} yet.`);
        }
    }
}

export function cardJsx({ accent_color: accent, components }: Card): string {
    return element('Container', ` accentColor={0x${(accent ?? 0).toString(HEX)}}`, components.map(partJsx));
}
