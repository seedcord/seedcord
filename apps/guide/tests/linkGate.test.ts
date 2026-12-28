import { describe, expect, it } from 'vite-plus/test';

import { brokenLinks, loadGuideSite, siteFrom } from './linkGate';

const COOLDOWN = '---\ntitle: Cooldown\n---\n\n## Per user\n\ntext\n\n## `cooldown()` options\n';

const SITE = siteFrom({
    pages: {
        '/': '---\ntitle: Start\n---\n\n## Philosophy\n',
        '/checks/cooldown': COOLDOWN
    },
    files: ['/portal-token.webp'],
    docsFiles: ['/llms.txt'],
    symbols: { core: { notice: [], paginator: ['start'] } }
});

function problemsIn(source: string): string[] {
    return brokenLinks(SITE, '/', `---\ntitle: Start\n---\n\n## Philosophy\n\n${source}\n`);
}

describe('the link gate', () => {
    it.each([
        ['a page', '[cooldowns](/checks/cooldown)'],
        ['a page written with its slash', '[cooldowns](/checks/cooldown/)'],
        ['a page with a query', '[cooldowns](/checks/cooldown/?tab=example)'],
        ['a heading on another page', '[per user](/checks/cooldown#per-user)'],
        ['a heading holding code', '[options](/checks/cooldown/#cooldown-options)'],
        ['a heading on this page', '[why](#philosophy)'],
        ["a page's markdown twin", '[the twin](/checks/cooldown.md)'],
        ['a public file', '![token](/portal-token.webp)'],
        ['a symbol', '[Notice](ref:core/Notice)'],
        ['a member of a symbol', '[start](ref:core/Paginator#start)'],
        ['a package', '[core](ref:core)'],
        ['the reference site', '[docs](https://seedcord.org/docs)'],
        ['a file on the reference site', '[llms.txt](https://seedcord.org/docs/llms.txt)'],
        ['another site', '[repo](https://github.com/seedcord/seedcord/tree/next/packages)']
    ])('passes a link to %s', (_what, link) => {
        expect(problemsIn(link)).toEqual([]);
    });

    it.each([
        ['a page that does not exist', '[gone](/checks/cooldowns)'],
        ['a heading the page does not have', '[gone](/checks/cooldown#per-guild)'],
        ['a heading this page does not have', '[gone](#principles)'],
        ['a missing public file', '![gone](/portal-secret.webp)'],
        ['a symbol the package does not export', '[gone](ref:core/Noticed)'],
        ['a member the symbol does not have', '[gone](ref:core/Paginator#stop)'],
        ['a symbol with nothing before its member', '[gone](ref:core/.Notice)'],
        ['a package with a trailing slash', '[gone](ref:core/)'],
        ['a symbol with a path after it', '[gone](ref:core/Notice/x)'],
        ['a relative page', '[gone](./cooldown)'],
        ['a package the reference site does not list', '[gone](ref:cor/Notice)'],
        ['a page that moved', '[moved](/gates/cooldown)'],
        ['a reference page by its url', '[Notice](https://seedcord.org/docs/packages/core/latest/classes/notice)'],
        [
            "a reference page's markdown twin by its url",
            '[Notice](https://seedcord.org/docs/packages/core/latest/classes/notice.md)'
        ],
        ['a file the reference site does not serve', '[gone](https://seedcord.org/docs/llm.txt)'],
        ['a page that does not exist, by reference', '[gone][g]\n\n[g]: /checks/cooldowns']
    ])('reports a link to %s', (_what, link) => {
        expect(problemsIn(link)).toHaveLength(1);
    });

    it('reports the line of the broken link', () => {
        expect(problemsIn('fine\n\n[gone](/nowhere)')).toEqual([expect.stringContaining('/:9 /nowhere')]);
    });
});

// it's doing a lot of work reading every guide page and the docs symbol
const WHOLE_GUIDE_TIMEOUT_MS = 30_000;

describe('the guide', () => {
    it(
        'links only to pages, headings, files, and symbols that exist',
        async () => {
            const site = await loadGuideSite();
            const problems = site.sources
                .entries()
                .flatMap(([route, source]) => brokenLinks(site, route, source))
                .toArray();

            expect(problems).toEqual([]);
        },
        WHOLE_GUIDE_TIMEOUT_MS
    );
});
