import { describe, expect, it } from 'vite-plus/test';

import { PostFolder } from '#tests/mdxPipeline';

describe('a fence title', () => {
    it('is set on the code element as data-title', async () => {
        using post = new PostFolder();

        const code = await post.compile('```ts title="src/bot.ts"\nconst a = 1;\n```');

        expect(code).toContain('data-title="src/bot.ts"');
    });
});

describe('smart quotes in a post', () => {
    it('replace the straight quotes in prose and headings', async () => {
        using post = new PostFolder();

        const code = await post.compile('## What "release candidate" means\n\nIt\'s "here" now.');

        expect(code).toContain('What “release candidate” means');
        expect(code).toContain('id="what-release-candidate-means"');
        expect(code).toContain('It’s “here” now.');
    });

    it("don't change code, dashes, or dots", async () => {
        using post = new PostFolder();

        const code = await post.compile('Run `say "hi"` -- then wait...\n\n```ts\nconst a = "b";\n```');

        expect(code).toContain(String.raw`say \"hi\"`);
        expect(code).toContain(' -- then wait...');
        expect(code).toContain(String.raw`const a = \"b\";`);
    });
});

describe('a heading in a post', () => {
    it.each([
        ['# one', 'h1'],
        ['##### five', 'h5']
    ])('fails the build on %s', async (source, depth) => {
        using post = new PostFolder();

        await expect(post.compile(source)).rejects.toThrow(`has an ${depth}. A post can use h2 through h4.`);
    });

    it('compiles h2 through h4', async () => {
        using post = new PostFolder();

        await expect(post.compile('## two\n\n### three\n\n#### four')).resolves.toContain('_components.h4');
    });
});
