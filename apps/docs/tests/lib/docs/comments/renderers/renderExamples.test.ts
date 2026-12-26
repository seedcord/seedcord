import { describe, expect, it } from 'vite-plus/test';

import { renderExamples } from '#lib/docs/comments/renderers/renderExamples';

import type { DocComment } from '@seedcord/docs-engine';

describe('renderExamples', () => {
    it('removes the backslash that the source puts before a decorator', async () => {
        const content = '```ts\n\\@Gated(GuildOnly())\nexport class Search {}\n```';
        // justified: renderExamples reads only the examples
        const [example] = await renderExamples({ examples: [{ content }] } as unknown as DocComment);

        expect(example?.code.text).toBe('@Gated(GuildOnly())\nexport class Search {}');
    });
});
