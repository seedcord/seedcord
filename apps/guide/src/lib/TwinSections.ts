import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import type { HeadingSection, PageSections } from '#lib/pageSections';
import type { SectionText } from '@seedcord/docs-search';
import type { RootContent } from 'mdast';

// a twin heading gets its page heading's id because the page's anchors come from this same plugin
const parser = unified().use(remarkParse).use(remarkHeading, { generateToc: false });

interface Block {
    start: number;
    end: number;
    heading?: { id: string; depth: number };
}

interface Printed {
    section: SectionText;
    blocks: Block[];
}

function blockOf(node: RootContent): Block {
    const { start, end } = node.position ?? {};
    if (start?.offset === undefined || end?.offset === undefined) throw new Error('remark-parse left a block unplaced');
    if (node.type !== 'heading') return { start: start.offset, end: end.offset };

    const id = node.data?.hProperties?.id;
    if (typeof id !== 'string') throw new Error('remarkHeading left a heading without an id');
    return { start: start.offset, end: end.offset, heading: { id, depth: node.depth } };
}

/** Cuts every section of one page out of its `.md` twin, keyed by the anchor ids of the page's headings. */
export class TwinSections {
    private readonly blocks: Block[];

    constructor(
        private readonly markdown: string,
        private readonly maxChars: number
    ) {
        const tree = parser.parse(markdown);
        // this is the title twinDocument adds, which the page itself renders without an anchor
        const [title] = tree.children;
        if (title?.type === 'heading' && title.depth === 1) tree.children.shift();
        parser.runSync(tree);
        this.blocks = tree.children.map(blockOf);
    }

    cut(): PageSections {
        const headings = this.blocks.flatMap((block, at) =>
            block.heading === undefined
                ? []
                : [[block.heading.id, this.headingSection(at, block.heading.depth)] as const]
        );
        return { intro: this.printed(-1, Number.POSITIVE_INFINITY).section, headings: Object.fromEntries(headings) };
    }

    private headingSection(at: number, depth: number): HeadingSection {
        const { section, blocks } = this.printed(at, depth);
        return {
            section,
            contains: blocks.flatMap((block) => (block.heading === undefined ? [] : [block.heading.id]))
        };
    }

    // the blocks after index `at`, up to the next heading at `depth` or shallower, cut to maxChars
    private printed(at: number, depth: number): Printed {
        const stop = this.blocks.findIndex(
            (block, index) => index > at && block.heading !== undefined && block.heading.depth <= depth
        );
        const body = this.blocks.slice(at + 1, stop === -1 ? undefined : stop);
        const [first] = body;
        if (first === undefined) return { section: { markdown: '', cut: false }, blocks: [] };

        const shown = body.filter((block, index) => index === 0 || block.end - first.start <= this.maxChars);
        const last = shown.at(-1) ?? first;
        return {
            section: { markdown: this.markdown.slice(first.start, last.end), cut: shown.length < body.length },
            blocks: shown
        };
    }
}
