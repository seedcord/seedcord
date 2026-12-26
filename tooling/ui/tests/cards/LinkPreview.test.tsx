import { toComponentEmbedJson } from 'discord-component-embed';
import { describe, expect, it } from 'vite-plus/test';

import { PREVIEW_EMOJI, PreviewCard, textFold } from '#src/cards/LinkPreview';

import type { PreviewCardProps } from '#src/cards/LinkPreview';
import type { ReactElement } from 'react';

const SOURCE = { emoji: PREVIEW_EMOJI.github, label: 'Source', url: 'https://github.com/seedcord/seedcord' };

const card = (body: string, extra: Partial<PreviewCardProps> = {}): ReactElement => (
    <PreviewCard
        accent={0}
        breadcrumb={['docs', '@seedcord/plugin-kysely', 'v0.5.2']}
        breadcrumbEmoji={PREVIEW_EMOJI.docs}
        title="OmitIndexSignature"
        titleEmoji={PREVIEW_EMOJI.type}
        body={body}
        subtext={['type']}
        menu={[{ links: [SOURCE] }]}
        {...extra}
    />
);

interface WireMenuGroup {
    label?: string;
    components: { label: string; emoji?: { name: string; id: string } }[];
}

interface WirePart {
    components?: { content?: string }[];
    accessory?: { label?: string; url?: string; groups?: WireMenuGroup[] };
    items?: { label: string }[];
}

function partsOf(element: ReactElement): WirePart[] {
    // justified: JSON.parse is untyped. toComponentEmbedJson writes these fields for the parts of a card
    const { component } = JSON.parse(toComponentEmbedJson(element)) as { component: { components: WirePart[] } };
    return component.components;
}

const foldLabels = (element: ReactElement): string[] =>
    partsOf(element).flatMap(({ items }) => items?.map(({ label }) => label) ?? []);

const paragraph = (n: number): string =>
    `Paragraph ${String(n)} explains how an empty object is assignable to a type with only an index signature.`;
const fence = (n: number): string =>
    ['```ts', `type Step${String(n)} = {} extends Record<string, unknown>`, "    ? 'yes'", "    : 'no';", '```'].join(
        '\n'
    );

const longSummaryWithCode = Array.from({ length: 20 }, (_, n) => `${paragraph(n)}\n\n${fence(n)}`).join('\n');

function bodyOf(element: ReactElement): string {
    const texts = partsOf(element).flatMap(({ components }) => components ?? []);
    const heading = texts.find(({ content }) => content?.startsWith('## '))?.content ?? '';
    return heading.slice(heading.indexOf('\n') + 1);
}

describe('PreviewCard', () => {
    it('ends a body that would push the card past the limit at the last whole block that fits', () => {
        const body = bodyOf(card(longSummaryWithCode));

        expect(body.endsWith('\n…')).toBe(true);
        expect(longSummaryWithCode.startsWith(body.slice(0, -'\n…'.length))).toBe(true);
        expect(body.match(/^```/gm)?.length ?? 0).toSatisfy((fences: number) => fences % 2 === 0);
    });

    it('keeps a body that fits as it is', () => {
        const body = `${paragraph(1)}\n\n${fence(1)}`;

        expect(bodyOf(card(body))).toBe(body);
    });

    it('puts the links in the menu beside the title, with the discord-component-embed link last', () => {
        const versions = {
            label: 'Versions',
            links: [{ emoji: PREVIEW_EMOJI.version, label: 'v0.15.0', url: 'https://seedcord.org/docs' }]
        };
        const element = card('Text.', { menu: [{ links: [SOURCE] }, versions, { label: 'Empty', links: [] }] });
        const groups = partsOf(element).flatMap(({ accessory }) => accessory?.groups ?? []);

        expect(groups.map(({ label, components }) => [label, components.map((item) => item.label)])).toEqual([
            [undefined, ['Source']],
            ['Versions', ['v0.15.0']],
            [undefined, ['Make a card like this yourself']]
        ]);
        expect(groups[0]?.components[0]?.emoji).toEqual({ name: 'sc_github', id: '1555953244336029828' });
    });

    it('shows the first set of folds that fits', () => {
        const tooBig = [textFold('Classes', 'x'.repeat(3000))];
        const smaller = [textFold('Classes', 'x'), textFold('Types', 'y')];

        expect(foldLabels(card('Text.', { folds: [tooBig, smaller, [textFold('Types', 'y')]] }))).toEqual([
            'Classes',
            'Types'
        ]);
    });

    it('removes the folds first and then shortens the body', () => {
        const body = Array.from({ length: 18 }, (_, n) => paragraph(n)).join('\n');
        const element = card(body, { folds: [[textFold('Signature', 'x'.repeat(1000))]] });

        expect(foldLabels(element)).toEqual([]);
        expect(bodyOf(element)).toBe(body);
    });

    it('ends the card of an old version with a button to the latest one', () => {
        const url = 'https://seedcord.org/docs/packages/core/latest';
        const oldVersion = { label: 'v0.15.0', latest: { label: 'v1.0.0', url } };
        const last = partsOf(card('Text.', { oldVersion })).at(-1);

        expect(last?.components?.[0]?.content).toBe('**This is v0.15.0**\nThe latest is v1.0.0.');
        expect(last?.accessory).toMatchObject({ label: 'Latest', url });
    });
});
