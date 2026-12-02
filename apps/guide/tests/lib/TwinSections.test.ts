import { twinDocument } from '@seedcord/ui/twin';
import { frontmatter } from 'fumadocs-core/content/md/frontmatter';
import { describe, expect, it } from 'vite-plus/test';

import { TwinSections } from '#lib/TwinSections';

import { pageAnchors, readGuidePages } from '#tests/linkGate';
import { twinOf } from '#tests/twinPipeline';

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

const sections = (markdown = TWIN): TwinSections => new TwinSections(markdown, { cap: 1000 });

describe('a section cut from a twin', () => {
    it('runs from below its heading to the next heading of the same or a higher level', () => {
        expect(sections().section('writing-a-notice')).toEqual({
            markdown: 'A notice takes a message.\n\n### Its options\n\nPass `ephemeral` to hide it.',
            cut: false
        });
    });

    it('gives a page matched without a heading the description and text above its first heading', () => {
        expect(sections().section(undefined)?.markdown).toBe(
            'Refuse a command with a notice.\n\nThrow a `Notice` to refuse a command.'
        );
    });

    it('finds a heading with code in it by the anchor the page gives it, and skips a heading inside a fence', () => {
        expect(sections().section('reading-it-from-a-notice')?.markdown).toBe(
            '```md title="notes.md"\n## not a heading\n```'
        );
    });

    it('slugs a heading that repeats the page title the way the page does', () => {
        expect(sections().section('throwing')).toEqual({ markdown: '', cut: false });
    });

    it('stops at the last whole block that fits under the cap and marks the section cut', () => {
        const short = new TwinSections(TWIN, { cap: 'A notice takes a message.'.length });

        expect(short.section('writing-a-notice')).toEqual({ markdown: 'A notice takes a message.', cut: true });
    });

    it('keeps the first block whole even when it runs past the cap', () => {
        const tiny = new TwinSections(TWIN, { cap: 1 });

        expect(tiny.section('writing-a-notice')).toEqual({ markdown: 'A notice takes a message.', cut: true });
    });

    it('picks out the ids whose section another listed section already contains', () => {
        expect(sections().nested(['its-options', 'writing-a-notice', 'throwing', 'not-a-heading'])).toEqual(
            new Set(['its-options'])
        );
    });

    it("returns undefined for an id the page doesn't have", () => {
        expect(sections().section('not-a-heading')).toBeUndefined();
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
                const { content, data } = frontmatter(source);
                // justified: every guide page's frontmatter sets a title, and the docs build rejects one without
                const { title } = data as { title: string };
                const twin = twinDocument({ title, body: await twinOf(content, { resolveRefs: false }) });
                const cut = new TwinSections(twin, { cap: Number.POSITIVE_INFINITY });

                for (const id of pageAnchors(source)) {
                    checked++;
                    if (cut.section(id) === undefined) missing.push(`${route}#${id}`);
                }
            }

            expect(missing).toEqual([]);
            expect(checked).toBeGreaterThan(0);
        },
        WHOLE_GUIDE_TIMEOUT_MS
    );
});
