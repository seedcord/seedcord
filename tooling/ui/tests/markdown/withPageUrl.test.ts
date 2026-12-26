import { describe, expect, it } from 'vite-plus/test';

import { withPageUrl } from '#src/markdown/withPageUrl';

const PAGE = 'https://seedcord.org/guide/commands/';

describe('withPageUrl', () => {
    it('adds the page to every link that only has a section', () => {
        const markdown = '**See [`guilds`](#guilds)** or [names](#names "Naming").\n\n> [Quoted](#quoted)\n';

        expect(withPageUrl(markdown, PAGE)).toBe(
            `**See [\`guilds\`](${PAGE}#guilds)** or [names](${PAGE}#names "Naming").\n\n> [Quoted](${PAGE}#quoted)\n`
        );
    });

    it('keeps other links, and code that looks like a link', () => {
        const markdown = '[Core](https://seedcord.org/guide/core/#start) `[a](#b)`\n\n```md\n[a](#b)\n```\n';

        expect(withPageUrl(markdown, PAGE)).toBe(markdown);
    });
});
