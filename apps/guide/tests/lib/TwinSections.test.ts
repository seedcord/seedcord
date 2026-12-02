import { twinDocument } from '@seedcord/ui/twin';
import { frontmatter } from 'fumadocs-core/content/md/frontmatter';
import { describe, expect, it } from 'vite-plus/test';

import { TwinSections } from '#lib/TwinSections';
import { pageAnchors, readGuidePages } from '#tests/linkGate';
import { twinOf } from '#tests/twinPipeline';

import type { PageSections } from '#lib/pageSections';

const BODY = [
    'Throw a `Notice` to refuse a command.',
    '## Writing a notice',
    'A notice takes a message.',
    '### Its options',
    'Pass `ephemeral` to hide it.',
    '## Reading it from a `Notice`',
    '```md title="notes.md"\n## not a heading\n```',
    '## Throwing'
].join('\n\n');

const TWIN = twinDocument({ title: 'Throwing', description: 'Refuse a command with a notice.', body: BODY });

const cut = (maxChars = 1000, markdown = TWIN): PageSections => new TwinSections(markdown, maxChars).cut();

describe('the sections cut from a twin', () => {
    it('runs a section from below its heading to the next heading of the same or a higher level', () => {
        expect(cut().headings['writing-a-notice']).toEqual({
            section: {
                markdown: 'A notice takes a message.\n\n### Its options\n\nPass `ephemeral` to hide it.',
                cut: false
            },
            contains: ['its-options']
        });
    });

    it('gives the intro the description and the text above the first heading', () => {
        expect(cut().intro.markdown).toBe('Refuse a command with a notice.\n\nThrow a `Notice` to refuse a command.');
    });

    it('finds a heading with code in it by the anchor the page gives it, and skips a heading inside a fence', () => {
        expect(cut().headings['reading-it-from-a-notice']?.section.markdown).toBe(
            '```md title="notes.md"\n## not a heading\n```'
        );
    });

    it('slugs a heading that repeats the page title the way the page does', () => {
        expect(cut().headings.throwing?.section).toEqual({ markdown: '', cut: false });
    });

    it('keeps a # heading in the body as a section of its own', () => {
        const sections = cut(1000, '# Title\n\nintro\n\n# Second\n\nafter\n');

        expect(sections.intro.markdown).toBe('intro');
        expect(sections.headings.second?.section.markdown).toBe('after');
    });

    it('stops at the last whole block that fits under the limit and marks the section cut', () => {
        expect(cut('A notice takes a message.'.length).headings['writing-a-notice']).toEqual({
            section: { markdown: 'A notice takes a message.', cut: true },
            contains: []
        });
    });

    it('keeps the first block whole even when it runs past the limit', () => {
        expect(cut(1).headings['writing-a-notice']?.section).toEqual({
            markdown: 'A notice takes a message.',
            cut: true
        });
    });
});

// it reads and compiles every page in the guide
const WHOLE_GUIDE_TIMEOUT_MS = 30_000;

describe('the twin of every guide page', () => {
    it(
        'has a section for every heading anchor on its page',
        async () => {
            const missing: string[] = [];
            let checked = 0;
            for (const [route, source] of await readGuidePages()) {
                const body = await twinOf(frontmatter(source).content, { resolveRefs: false });
                const { headings } = new TwinSections(twinDocument({ title: route, body }), Infinity).cut();

                for (const id of pageAnchors(source)) {
                    checked++;
                    if (!(id in headings)) missing.push(`${route}#${id}`);
                }
            }

            expect(missing).toEqual([]);
            expect(checked).toBeGreaterThan(0);
        },
        WHOLE_GUIDE_TIMEOUT_MS
    );
});
