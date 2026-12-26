import { rehypeFenceTitle } from '@seedcord/ui/code/fence';
import { remarkHeadingRange } from '@seedcord/ui/markdown/remarkHeadingRange';
import { defineConfig } from 'fumadocs-mdx/config';
import remarkSmartypants from 'remark-smartypants';

import { remarkPostFiles } from './src/lib/blog/postFiles';

export default defineConfig({
    mdxOptions: {
        // CodeCard in mdxComponents.tsx highlights every fence
        rehypeCodeOptions: false,
        remarkStructureOptions: false,
        // remarkPostFiles sizes the images itself
        remarkImageOptions: false,
        remarkPlugins: [
            [remarkHeadingRange, { subject: 'A post' }],
            remarkPostFiles,
            [remarkSmartypants, { dashes: false, ellipses: false }]
        ],
        rehypePlugins: [rehypeFenceTitle]
    }
});
