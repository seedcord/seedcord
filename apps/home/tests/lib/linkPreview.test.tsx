import { PreviewCard } from '@seedcord/ui/cards';
import { toComponentEmbedJson } from 'discord-component-embed';
import { describe, expect, it } from 'vite-plus/test';

import { blogPreview, HOME_PREVIEW, postPreview } from '#lib/linkPreview';
import { POST } from '#tests/fixtures/post';

import type { PostSummary } from '#lib/blog/summary';
import type { PreviewCardProps } from '@seedcord/ui/cards';

const dayIn = (timeZone: string, seconds: number): string =>
    new Date(seconds * 1000).toLocaleDateString('en-CA', { timeZone });

const cardJson = (props: PreviewCardProps): string => toComponentEmbedJson(<PreviewCard {...props} />);

describe('postPreview', () => {
    it('shows the author, a discord date, and the read time', () => {
        const [byline, , minutes] = postPreview(POST, '').subtext ?? [];

        expect([byline, minutes]).toEqual(['**Dhruv**', '6 min read']);
    });

    it.each(['America/Los_Angeles', 'Pacific/Noumea'])('shows the post date to a reader in %s', (timeZone) => {
        const seconds = Number(/<t:(\d+):D>/.exec(postPreview(POST, '').subtext?.[1] ?? '')?.[1]);

        expect(dayIn(timeZone, seconds)).toBe(POST.created);
    });

    it('links the markdown copy of a listed post only', () => {
        const labels = (unlisted: boolean): string[] =>
            postPreview({ ...POST, unlisted }, '').menu.flatMap(({ links }) => links.map(({ label }) => label));

        expect(labels(false)).toEqual(['All posts', 'Markdown', 'Edit on GitHub']);
        expect(labels(true)).toEqual(['All posts', 'Edit on GitHub']);
    });

    it("doesn't show the banner when the post doesn't have a cover", () => {
        expect(postPreview(POST, '').bannerUrl).toBeUndefined();
    });

    it("makes a fold for each section, with the section's first picture", () => {
        const picture = 'https://seedcord.org/blog/typed-custom-ids/wire.webp';
        const json = cardJson(postPreview(POST, `## The wire\n\nEach field is packed.\n\n![The wire](${picture})`));

        expect(json).toContain('"label":"The wire"');
        expect(json).toContain(picture);
        expect(json).toContain('(https://seedcord.org/blog/typed-custom-ids/#the-wire)');
    });
});

describe('blogPreview', () => {
    const posts = Array.from({ length: 7 }, (_, n): PostSummary => ({
        ...POST,
        slug: `post-${String(n)}`,
        url: `/blog/post-${String(n)}/`,
        title: `Post ${String(n)}`,
        thumbnail: { src: `/blog/post-${String(n)}/thumbnail.webp`, width: 1280, height: 720 }
    }));
    const titlesIn = (json: string): string[] => json.match(/Post \d/g) ?? [];

    it('shows the latest post, then the next four in a fold', () => {
        const json = cardJson(blogPreview(posts));
        const [aboveFold = '', inFold = ''] = json.split('"Older posts"');

        expect(titlesIn(aboveFold)).toEqual(['Post 0']);
        expect(titlesIn(inFold)).toEqual(['Post 1', 'Post 2', 'Post 3', 'Post 4']);
    });

    it('shows fewer older posts when four are too big for the card', () => {
        const long = posts.map((post) => ({ ...post, description: 'x'.repeat(500) }));
        const shown = titlesIn(cardJson(blogPreview(long)));

        expect(shown.length).toBeGreaterThan(1);
        expect(shown.length).toBeLessThan(5);
    });

    it('makes a card for an empty blog', () => {
        expect(cardJson(blogPreview([]))).not.toContain('Older posts');
    });
});

describe('HOME_PREVIEW', () => {
    it('fits every fold in the card', () => {
        const labels = HOME_PREVIEW.folds.flat().map(({ label }) => label);
        const json = cardJson(HOME_PREVIEW);

        expect(labels).not.toHaveLength(0);
        expect(labels.filter((label) => !json.includes(`"label":"${label}"`))).toEqual([]);
    });
});
