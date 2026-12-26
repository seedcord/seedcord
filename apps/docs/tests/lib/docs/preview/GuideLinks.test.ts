import { describe, expect, it } from 'vite-plus/test';

import { GuideLinks } from '#lib/docs/preview/GuideLinks';

interface PageOptions {
    title?: string;
    intro?: string;
    uses?: Record<string, number>;
}

function page(file: string, { title = 'A page', intro = 'Intro.', uses = {} }: PageOptions): [string, string] {
    const code = Object.entries(uses).flatMap(([name, count]) => new Array<string>(count).fill(`new ${name}();`));
    const links = Object.keys(uses).map((name) => `[\`Name\`](ref:core/${name})`);
    const body = [intro, '## Usage', '```ts', ...code, '```', '', ...links];
    return [file, ['---', `title: ${title}`, '---', '', ...body].join('\n')];
}

const titles = (guide: GuideLinks, symbol: string, pkg = 'core'): string[] =>
    guide.forSymbol(pkg, symbol).map(({ label }) => label);

describe('GuideLinks', () => {
    it('links the page that uses a symbol the most', () => {
        const guide = new GuideLinks([
            page('checks/cooldown.mdx', { title: 'Cooldowns', uses: { Cooldown: 8 } }),
            page('checks/gates.mdx', { title: 'Gates', uses: { Cooldown: 2 } })
        ]);

        expect(guide.forSymbol('core', 'Cooldown')).toEqual([
            expect.objectContaining({
                label: 'Cooldowns',
                url: 'https://seedcord.org/guide/checks/cooldown/',
                description: 'in the guide'
            })
        ]);
    });

    it("doesn't link a page that only uses the symbol a few times", () => {
        const guide = new GuideLinks([page('checks/gates.mdx', { uses: { Cooldown: 4 } })]);

        expect(titles(guide, 'Cooldown')).toEqual([]);
    });

    it('links a page with few uses when its title and its intro are about the symbol', () => {
        const about = {
            title: 'The Cooldown gate',
            intro: 'Use [`Cooldown`](ref:core/Cooldown).',
            uses: { Cooldown: 1 }
        };
        const guide = new GuideLinks([page('checks/cooldown.mdx', about)]);

        expect(titles(guide, 'Cooldown')).toEqual(['The Cooldown gate']);
    });

    it('links two pages at most', () => {
        const pages = ['one', 'two', 'three'].map((title) =>
            page(`${title}.mdx`, { title: `Cooldown ${title}`, uses: { Cooldown: 6 } })
        );

        expect(titles(new GuideLinks(pages), 'Cooldown')).toEqual(['Cooldown one', 'Cooldown two']);
    });

    it("doesn't count a longer name that contains the symbol", () => {
        const guide = new GuideLinks([page('a.mdx', { uses: { CooldownOptions: 9, Cooldown: 1 } })]);

        expect(titles(guide, 'Cooldown')).toEqual([]);
    });

    it('finds the same page for a symbol on core, gateway, and http', () => {
        const guide = new GuideLinks([page('commands/index.mdx', { title: 'Commands', uses: { SlashHandler: 9 } })]);

        expect(titles(guide, 'SlashHandler', 'gateway')).toEqual(['Commands']);
        expect(titles(guide, 'SlashHandler', 'http')).toEqual(['Commands']);
        expect(guide.forSymbol('core', 'SlashHandler')[0]?.url).toBe('https://seedcord.org/guide/commands/');
    });

    it("links the first guide page in a readme's Usage section", () => {
        const guide = new GuideLinks([page('plugins/tasks.mdx', { title: 'Tasks' })]);
        const readme = [
            '# tasks',
            'The [docs for agents](https://seedcord.org/guide/llms.txt).',
            '## Usage',
            'Read the [Tasks guide](https://seedcord.org/guide/plugins/tasks) next.'
        ].join('\n\n');

        expect(guide.forReadme(readme).map(({ label }) => label)).toEqual(['Tasks']);
        expect(guide.forReadme('## Usage data\n\n[Tasks](https://seedcord.org/guide/plugins/tasks)')).toEqual([]);
    });
});
