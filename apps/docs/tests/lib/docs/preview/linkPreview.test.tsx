import { PREVIEW_EMOJI, PreviewCard } from '@seedcord/ui/cards';
import { toComponentEmbed } from 'discord-component-embed';
import { ComponentType } from 'discord-api-types/v10';
import ts from 'typescript';
import { describe, expect, it } from 'vite-plus/test';

import { docsFrontPreview, packagePreview, symbolPreview } from '#lib/docs/preview/linkPreview';

import type { VersionPage } from '#lib/docs/preview/otherVersions';
import type { ResolvedEntity } from '#lib/docs/resolveEntity';
import type { NavigationCategory, PackageCatalogEntry, PackageVersionCatalog } from '#lib/docs/types';
import type { EntityTone } from '@seedcord/docs-engine/client';
import type { PreviewCardProps, PreviewLink } from '@seedcord/ui/cards';

function syntaxErrorsIn(tsx: string): string[] | undefined {
    const { diagnostics } = ts.transpileModule(tsx, {
        fileName: 'card.tsx',
        reportDiagnostics: true,
        compilerOptions: { jsx: ts.JsxEmit.Preserve }
    });
    return diagnostics?.map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'));
}

// justified: the builders read id, label and isLatest off a version
const LATEST = { id: '0.9.2', label: 'v0.9.2', isLatest: true } as PackageVersionCatalog;
const OLD = { id: '0.8.0', label: 'v0.8.0', isLatest: false } as PackageVersionCatalog;

const LATEST_PAGE: VersionPage = { version: LATEST, path: '/packages/core/latest' };
const OLD_PAGE: VersionPage = { version: OLD, path: '/packages/core/0.8.0' };

// justified: the builders read only these catalog fields
const ENTRY = {
    id: 'core',
    manifestName: '@seedcord/core',
    label: 'core',
    description: 'Foundational code shared by both transports.',
    workspace: 'packages',
    symbolCounts: new Map<EntityTone, number>([
        ['class', 2],
        ['function', 3]
    ]),
    versions: [LATEST, OLD]
} as unknown as PackageCatalogEntry;

const GUIDE_LINK: PreviewLink = {
    emoji: PREVIEW_EMOJI.guide,
    label: 'Cooldowns',
    url: 'https://seedcord.org/guide/checks/cooldown/',
    description: 'in the guide'
};

const code = (text: string): object => ({ text, html: '' });
const prose = (...plain: string[]): object[] => plain.map((text) => ({ plain: text, html: '' }));
const labels = (...names: string[]): object[] => names.map((label) => ({ label }));
const names = (count: number, prefix: string): string[] => Array.from({ length: count }, (_, at) => `${prefix}${at}`);

const TYPE = { kind: 'type', declaration: code('type Thing = string;') };

function symbolCard(
    entity: Record<string, unknown>,
    { version = LATEST, latestPath }: { version?: PackageVersionCatalog; latestPath?: string } = {}
): PreviewCardProps {
    const shared = { displayPackage: 'core', manifestPackage: '@seedcord/core', summary: [], summaryExamples: [] };
    // justified: symbolPreview reads the entity through entityCard and these fields
    const resolved = {
        entry: ENTRY,
        version,
        entity: { name: 'Thing', signature: code('class Thing'), ...shared, ...entity },
        segments: ['classes', 'thing']
    } as unknown as ResolvedEntity;
    const otherVersions = [version.isLatest ? OLD_PAGE : LATEST_PAGE];
    return symbolPreview({ resolved, latestPath, guideLinks: [GUIDE_LINK], otherVersions });
}

const categories = (groups: [EntityTone, string[]][]): NavigationCategory[] =>
    groups.map(([tone, items]) => ({
        id: 'classes',
        title: tone,
        tone,
        items: items.map((label) => ({ id: label, label, href: `/packages/core/latest/classes/${label}` }))
    }));

function packageCard(source: Partial<Parameters<typeof packagePreview>[0]> = {}): PreviewCardProps {
    return packagePreview({
        entry: ENTRY,
        version: LATEST,
        versionCategories: [],
        folderUrl: SOURCE,
        readme: '',
        guideLinks: [GUIDE_LINK],
        otherVersions: [source.version?.isLatest === false ? LATEST_PAGE : OLD_PAGE],
        ...source
    });
}

const SOURCE = 'https://github.com/seedcord/seedcord/tree/next/packages/core';

const menuOf = ({ menu }: PreviewCardProps): string[][] => menu.map(({ links }) => links.map(({ label }) => label));

// reads the finished card because PreviewCard chooses the folds
function foldsOf(card: PreviewCardProps): Record<string, string> {
    const { components } = toComponentEmbed(<PreviewCard {...card} />).component;
    const folds = components.flatMap((part) => (part.type === ComponentType.Collapsible ? part.items : []));
    return Object.fromEntries(
        folds.map((fold) => [
            fold.label,
            fold.components.map((part) => ('content' in part ? part.content : '')).join('\n')
        ])
    );
}

describe('symbolPreview', () => {
    const classOf = (parts: Record<string, unknown>): Record<string, unknown> => ({
        kind: 'class',
        constructors: [],
        properties: [],
        methods: [],
        ...parts
    });

    it('counts only the kinds of members that a class has', () => {
        const card = symbolCard(classOf({ constructors: labels('constructor'), properties: labels('a', 'b', 'c') }));

        expect(card.subtext).toEqual(['class', '1 constructor', '3 properties']);
    });

    it('folds the example, the signature, and the members of a class', () => {
        const folds = foldsOf(
            symbolCard(
                classOf({
                    summaryExamples: [{ code: code('new Thing();') }],
                    properties: labels('name'),
                    methods: labels('start')
                })
            )
        );

        expect(folds).toEqual({
            Example: '```ts\nnew Thing();\n```',
            Signature: '```ts\nclass Thing\n```',
            Members: '`name` `start()`'
        });
    });

    it('shortens a long list of members, then removes the example, to fit the card', () => {
        const members = labels(...names(400, 'aRatherLongMemberName'));
        const example = [{ code: code('x'.repeat(2900)) }];

        expect(foldsOf(symbolCard(classOf({ properties: members }))).Members).toMatch(/`aRather\w+` and \d+ more$/);
        expect(Object.keys(foldsOf(symbolCard(classOf({ properties: members, summaryExamples: example }))))).toEqual([
            'Signature',
            'Members'
        ]);
    });

    it('describes the parameters of a function with one signature', () => {
        const parameters = [
            { name: 'wire', optional: false, documentation: prose('The raw id.\nSecond line.') },
            { name: 'now', optional: true, documentation: [] }
        ];
        const card = symbolCard({ kind: 'function', signatures: [{ code: code('decode()'), parameters }] });

        expect(card.subtext).toEqual(['function', '2 parameters']);
        expect(foldsOf(card)).toEqual({
            Parameters: '- `wire` The raw id. Second line.\n- `now?`',
            Signature: '```ts\ndecode()\n```'
        });
    });

    it('only counts the overloads of a function with more than one signature', () => {
        const signature = { code: code('decode()'), parameters: [] };
        const card = symbolCard({ kind: 'function', signatures: [signature, signature] });

        expect(card.subtext).toEqual(['function', '2 overloads']);
        expect(foldsOf(card)).toEqual({});
    });

    it('describes each member of a small enum, and lists a big one by name', () => {
        const members = (count: number): object[] =>
            names(count, 'Member').map((label) => ({ id: label, label, summary: prose('What it means.') }));
        const small = symbolCard({ kind: 'enum', members: members(2) });

        expect(small.subtext).toEqual(['enum', '2 members']);
        expect(foldsOf(small).Members?.split('\n')[0]).toBe(
            '- [`Member0`](https://seedcord.org/docs/packages/core/0.9.2/classes/thing#Member0) What it means.'
        );
        expect(foldsOf(symbolCard({ kind: 'enum', members: members(90) })).Members).toMatch(
            /^`Member0` .* and 50 more$/
        );
    });

    it('shows only the kind and the declaration of a type', () => {
        const card = symbolCard(TYPE);

        expect(card.subtext).toEqual(['type']);
        expect(foldsOf(card)).toEqual({ Signature: '```ts\ntype Thing = string;\n```' });
    });

    it('links an old version to the same symbol on the latest version', () => {
        const card = symbolCard(TYPE, { version: OLD, latestPath: '/packages/core/latest/types/thing' });

        expect(card.oldVersion).toEqual({
            label: 'v0.8.0',
            latest: { label: 'v0.9.2', url: 'https://seedcord.org/docs/packages/core/latest/types/thing' }
        });
        expect(card.breadcrumb).toEqual(['docs', '@seedcord/core', 'v0.8.0']);
        expect(foldsOf(card)).toEqual({});
    });

    it("links an old version to the latest package page when the latest version doesn't have that symbol", () => {
        const card = symbolCard(TYPE, { version: OLD });

        expect(card.oldVersion?.latest.url).toBe('https://seedcord.org/docs/packages/core/latest');
    });

    it('puts the guide pages first in the menu, but only on the latest version', () => {
        const sourceUrl = `${SOURCE}/src/Thing.ts`;

        expect(menuOf(symbolCard({ ...TYPE, sourceUrl }))).toEqual([['Cooldowns', 'Source', 'Markdown'], ['v0.8.0']]);
        expect(menuOf(symbolCard(TYPE, { version: OLD }))).toEqual([['Markdown'], ['Latest, v0.9.2']]);
    });

    it('makes the links of a summary absolute and joins its wrapped lines', () => {
        const plain = [
            'Reads a `CustomId` from',
            '  the [`Cooldown`](/docs/packages/core/latest/functions/cooldown) gate.',
            '',
            '- a bullet that',
            '  wraps',
            '  - a nested bullet',
            '1. a numbered line'
        ].join('\n');

        expect(symbolCard({ ...TYPE, summary: prose(plain) }).body).toBe(
            [
                'Reads a `CustomId` from the [`Cooldown`](https://seedcord.org/docs/packages/core/latest/functions/cooldown) gate.',
                '',
                '- a bullet that wraps',
                '  - a nested bullet',
                '1. a numbered line'
            ].join('\n')
        );
    });

    it('removes the blank lines between list items', () => {
        const plain = 'Error codes.\n\n\n\n- `One`: first.\n\n\n\n- `Two`: second.';

        expect(symbolCard({ ...TYPE, summary: prose(plain) }).body).toBe(
            'Error codes.\n\n- `One`: first.\n- `Two`: second.'
        );
    });

    it('joins the lines around a code block and keeps the ones inside it', () => {
        const plain = [
            'Decodes a',
            'wire.',
            '',
            '```ts',
            'const a = 1;',
            '  [`b`](/docs/x);',
            '```',
            'Throws on a',
            'bad prefix.'
        ].join('\n');

        expect(symbolCard({ ...TYPE, summary: prose(plain) }).body).toBe(
            ['Decodes a wire.', '```ts', 'const a = 1;', '  [`b`](/docs/x);', '```', 'Throws on a bad prefix.'].join(
                '\n'
            )
        );
    });
});

describe('packagePreview', () => {
    const README = [
        '## Installation',
        '```sh\npnpm add @seedcord/core\n```',
        '## Usage',
        '```ts\nbot.start();\n```'
    ].join('\n\n');

    it('starts with the install command and the usage sample, then links the names of each kind', () => {
        const versionCategories = categories([['class', ['Bus', 'Kv']]]);

        expect(foldsOf(packageCard({ readme: README, versionCategories }))).toEqual({
            'Get started': '```sh\npnpm add @seedcord/core\n```\n```ts\nbot.start();\n```',
            'class (2)': `${PREVIEW_EMOJI.class} [Bus](https://seedcord.org/docs/packages/core/latest/classes/Bus), [Kv](https://seedcord.org/docs/packages/core/latest/classes/Kv)`
        });
    });

    it('shortens the names first and then removes the usage sample', () => {
        const versionCategories = categories([['class', names(300, 'SomeClass')]]);
        const long = README.replace('bot.start();', 'x'.repeat(2900));

        const folds = foldsOf(packageCard({ readme: README, versionCategories }));
        expect(folds['Get started']).toContain('bot.start();');
        expect(folds['class (300)']).toMatch(/ `SomeClass0` .* and 260 more$/);
        expect(foldsOf(packageCard({ readme: long, versionCategories }))['Get started']).toBe(
            '```sh\npnpm add @seedcord/core\n```'
        );
    });

    it('puts the guide page, npm, the source, and the markdown copy in the menu of the latest version', () => {
        const card = packageCard();

        expect(menuOf(card)).toEqual([['Cooldowns', 'npm', 'Source', 'Markdown'], ['v0.8.0']]);
        expect(card.menu[0]?.links[1]?.url).toBe('https://www.npmjs.com/package/@seedcord/core');
        expect(card.breadcrumb).toEqual(['docs', 'packages', 'v0.9.2']);
    });

    it('gives an old version its own npm page, its kinds three to a row, and a link to the latest', () => {
        const card = packageCard({
            version: OLD,
            versionCategories: categories([
                ['class', names(1, 'C')],
                ['interface', names(2, 'I')],
                ['type', names(3, 'T')],
                ['function', names(4, 'f')]
            ])
        });

        const rows = card.extraText?.split('\n').map((row) => row.replaceAll(/<:\w+:\d+> /g, ''));
        expect(rows).toEqual(['1 class  2 interfaces  3 types', '4 functions']);
        expect(menuOf(card)).toEqual([['Latest, v0.9.2'], ['npm', 'Source']]);
        expect(card.menu[1]?.links[0]?.url).toBe('https://www.npmjs.com/package/@seedcord/core/v/0.8.0');
        expect(card.breadcrumb).toEqual(['docs', 'packages', 'v0.8.0']);
        expect(card.oldVersion?.latest).toEqual({
            label: 'v0.9.2',
            url: 'https://seedcord.org/docs/packages/core/latest'
        });
    });

    it('shows the JSX of its own card on the discord-component-embed page', () => {
        const entry = { ...ENTRY, id: 'discord-component-embed', manifestName: 'discord-component-embed' };
        const fold = foldsOf(packageCard({ entry }))['How this card is made'] ?? '';
        const source = /^```tsx\n([^`]+)\n```$/.exec(fold)?.[1] ?? '';

        expect(source).toMatch(
            /^<Container accentColor=\{0x[\da-f]+\}>\n {2}<TextDisplay>-# docs › packages › v0\.9\.2</
        );
        expect(source).toContain('<TextDisplay>{/* you are here */}</TextDisplay>');
        expect(syntaxErrorsIn(source)).toEqual([]);
    });
});

describe('docsFrontPreview', () => {
    const plugin = {
        ...ENTRY,
        id: 'plugin-tasks',
        manifestName: '@seedcord/plugin-tasks',
        label: 'plugin-tasks',
        workspace: 'plugins'
    };
    const emitter = {
        ...ENTRY,
        id: 'event-emitter',
        manifestName: '@seedcord/event-emitter',
        label: 'event-emitter',
        description: 'Typed event emitter with waitFor, for Node and the edge'
    };
    const other = { ...ENTRY, id: 'types', label: 'types' };

    it('counts the packages and every symbol across them', () => {
        expect(docsFrontPreview([ENTRY]).subtext).toEqual(['1 package', '5 symbols']);
    });

    it('groups the packages and describes the ones that work without seedcord', () => {
        const { 'Start a new bot': start, ...groups } = foldsOf(docsFrontPreview([ENTRY, plugin, emitter, other]));

        expect(start).toContain('pnpm create seedcord');
        expect(groups).toEqual({
            Framework: '- [core](https://seedcord.org/docs/packages/core/latest)',
            Plugins: '- [plugin-tasks](https://seedcord.org/docs/packages/plugin-tasks/latest)',
            'Use them without seedcord':
                '- [event-emitter](https://seedcord.org/docs/packages/event-emitter/latest)\n  -# Typed event emitter with waitFor',
            'The rest': '`types`'
        });
    });
});
