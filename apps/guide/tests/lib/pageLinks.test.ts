import { describe, expect, it } from 'vite-plus/test';

import { compileGuideMdx } from '#tests/mdxPipeline';

describe('a link to another guide page', () => {
    it('adds the trailing slash that the page url ends in', async () => {
        const code = await compileGuideMdx('Read [cooldowns](/checks/cooldown) first.');

        expect(code).toContain('href="/checks/cooldown/"');
    });

    it('keeps its anchor after the slash', async () => {
        const code = await compileGuideMdx('See [the intent](/events/messages#what-the-intent-gates).');

        expect(code).toContain('href="/events/messages/#what-the-intent-gates"');
    });

    it('gains the slash when written as a reference', async () => {
        const code = await compileGuideMdx('Read [cooldowns][c] first.\n\n[c]: /checks/cooldown\n');

        expect(code).toContain('href="/checks/cooldown/"');
    });

    it('keeps the written link when it already ends in a slash', async () => {
        const code = await compileGuideMdx('Back to [the start](/).');

        expect(code).toContain('href="/"');
    });

    it.each([
        ['a file', '[the twin](/commands/options.md)', 'href="/commands/options.md"'],
        ['an anchor on this page', '[below](#options)', 'href="#options"'],
        [
            'another site',
            '[docs](https://seedcord.org/docs/packages/core)',
            'href="https://seedcord.org/docs/packages/core"'
        ]
    ])("doesn't change a link to %s", async (_what, source, href) => {
        expect(await compileGuideMdx(source)).toContain(href);
    });
});
