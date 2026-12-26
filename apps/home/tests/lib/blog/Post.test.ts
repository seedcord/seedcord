import { describe, expect, it } from 'vite-plus/test';

import { Post } from '#lib/blog/Post';

import type { BlogPost } from '#lib/blog/source';

const COVER = { src: '/blog/a-post/cover.webp', width: 2048, height: 608, alt: 'the cover' };
const THUMBNAIL = { src: '/blog/a-post/thumbnail.webp', width: 1600, height: 900 };

function postWith(data: object): Post {
    // safe because Post uses only these fields
    const page = {
        path: 'a-post/index.mdx',
        absolutePath: '/content/blog/a-post/index.mdx',
        data: {
            title: 'A post',
            description: 'About a post.',
            authors: ['materwelonDhruv'],
            created: '2026-10-19',
            unlisted: false,
            getText: () => Promise.resolve(''),
            ...data
        }
    };
    return new Post(page as unknown as BlogPost);
}

describe('Post summary thumbnail', () => {
    it('uses the thumbnail when the post sets one', async () => {
        const post = await postWith({ cover: COVER, thumbnail: THUMBNAIL }).summary();

        expect(post.thumbnail).toEqual(THUMBNAIL);
    });

    it('falls back to the cover', async () => {
        const post = await postWith({ cover: COVER }).summary();

        expect(post.thumbnail).toEqual(COVER);
    });
});

describe('Post markdown', () => {
    it('adds the post url to a section link', async () => {
        const markdown = await postWith({ getText: () => Promise.resolve('Read [the wire](#the-wire).') }).markdown();

        expect(markdown).toContain('[the wire](https://seedcord.org/blog/a-post/#the-wire)');
    });
});
