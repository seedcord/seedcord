import { Collapsible, CollapsibleItem, Container, toComponentEmbedJson } from 'discord-component-embed';
import { describe, expect, it } from 'vite-plus/test';

import { sectionFolds } from '#src/cards/sectionFolds';

import type { PreviewFold } from '#src/cards/LinkPreview';

const PAGE = 'https://seedcord.org/guide/checks/gates/';

interface WireItem {
    label: string;
    components: { content?: string; items?: { media: { url: string } }[] }[];
}

function shown(folds: readonly PreviewFold[] | undefined = []): [string, ...string[]][] {
    const json = toComponentEmbedJson(
        <Container>
            <Collapsible>
                {folds.map(({ label, content }) => (
                    <CollapsibleItem key={label} label={label}>
                        {content}
                    </CollapsibleItem>
                ))}
            </Collapsible>
        </Container>
    );
    // justified: JSON.parse is untyped. the card above holds one collapsible
    const { component } = JSON.parse(json) as { component: { components: [{ items: WireItem[] }] } };
    return component.components[0].items.map(({ label, components }) => [
        label,
        ...components.flatMap(({ content, items }) => content ?? items?.map(({ media }) => media.url) ?? [])
    ]);
}

const markdown = (...blocks: string[]): string => blocks.join('\n\n');

describe('sectionFolds', () => {
    it("opens each section with its first paragraph and a link to the section's heading", () => {
        const [all] = sectionFolds(
            markdown('Intro.', '## Guild `only`', 'Refuses a dm.', 'More.', '### Nested', 'Deeper.', '## Next', 'Two:'),
            PAGE
        );

        expect(shown(all)).toEqual([
            ['Guild only', `Refuses a dm.\n[Keep reading](${PAGE}#guild-only)`],
            ['Next', `Two.\n[Keep reading](${PAGE}#next)`]
        ]);
    });

    it('cuts a long paragraph between two words and ends it with an ellipsis', () => {
        const [all] = sectionFolds(markdown('## Long', 'word '.repeat(60).trim()), PAGE);
        const [text = ''] = shown(all)[0]?.slice(1) ?? [];

        expect(text.split('\n')[0]).toMatch(/^(word )+word…$/);
        expect(text.length).toBeLessThan(300);
    });

    it('never cuts inside a link', () => {
        const link = `[${'a long label '.repeat(4)}end](https://seedcord.org)`;
        const [all] = sectionFolds(markdown('## Long', `${'word '.repeat(34)}${link} tail`), PAGE);

        expect(shown(all)[0]?.[1]).toMatch(/^(word )+word…\n\[Keep reading\]/);
    });

    it('links the sections that open with something else in a last fold', () => {
        const table = '| a | b |\n| - | - |\n| 1 | 2 |';
        const [all] = sectionFolds(markdown('## Text', 'Words.', '## Table', table, '## Code', '```ts\na\n```'), PAGE);

        expect(shown(all).at(-1)).toEqual(['Also on this page', `- [Table](${PAGE}#table)\n- [Code](${PAGE}#code)`]);
    });

    it('opens one section fewer in each smaller set, down to links only', () => {
        const sets = sectionFolds(markdown('## One', 'First.', '## Two', 'Second.'), PAGE);

        expect(sets.map((folds) => shown(folds).map(([label]) => label))).toEqual([
            ['One', 'Two'],
            ['One', 'Also on this page'],
            ['On this page']
        ]);
    });

    it("shows a section's first picture only when the pictures option is on", () => {
        const picture = 'https://seedcord.org/blog/a/one.webp';
        const source = markdown('## Shots', 'Look.', `![One](${picture})`, '![Two](https://seedcord.org/two.webp)');
        const text = `Look.\n[Keep reading](${PAGE}#shots)`;

        expect(shown(sectionFolds(source, PAGE, { pictures: true })[0])).toEqual([['Shots', picture, text]]);
        expect(shown(sectionFolds(source, PAGE)[0])).toEqual([['Shots', text]]);
    });

    it("doesn't make folds for a page without sections", () => {
        expect(sectionFolds('Only an intro.', PAGE)).toEqual([]);
    });
});
