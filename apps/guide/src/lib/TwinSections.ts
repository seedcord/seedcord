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

interface PageText {
    description?: string | undefined;
    body: string;
}

interface Printed {
    section: SectionText;
    // the index after the last block the section prints
    end: number;
}

function blockOf(node: RootContent): Block {
    const { start, end } = node.position ?? {};
    if (start?.offset === undefined || end?.offset === undefined) throw new Error('remark-parse left a block unplaced');
    if (node.type !== 'heading') return { start: start.offset, end: end.offset };

    const id = node.data?.hProperties?.id;
    if (typeof id !== 'string') throw new Error('remarkHeading left a heading without an id');
    return { start: start.offset, end: end.offset, heading: { id, depth: node.depth } };
}

/** Cuts every section of one page out of the Markdown its `.md` twin prints, keyed by the anchor ids of its headings. */
export class TwinSections {
    private readonly blocks: Block[];
    private readonly description: string | undefined;
    private readonly body: string;

    constructor(
        { description, body }: PageText,
        private readonly maxChars: number
    ) {
        this.description = description;
        this.body = body;
        this.blocks = parser.runSync(parser.parse(body)).children.map(blockOf);
    }

    cut(): PageSections {
        const headings = this.blocks.flatMap((block, at) =>
            block.heading === undefined
                ? []
                : [[block.heading.id, this.headingSection(at, block.heading.depth)] as const]
        );
        return { intro: this.intro(), headings: Object.fromEntries(headings) };
    }

    private intro(): SectionText {
        const firstHeading = this.blocks.findIndex((block) => block.heading !== undefined);
        const { markdown, truncated } = this.printed(
            0,
            firstHeading === -1 ? this.blocks.length : firstHeading
        ).section;
        const parts = [this.description, markdown].filter((part) => part !== undefined && part !== '');
        return { markdown: parts.join('\n\n'), truncated };
    }

    private headingSection(at: number, depth: number): HeadingSection {
        const { section, end } = this.printed(at + 1, this.stopAfter(at, depth));
        const contains = this.blocks.slice(at + 1, end).flatMap((block, offset) => {
            const { heading } = block;
            const whole = heading !== undefined && this.stopAfter(at + 1 + offset, heading.depth) <= end;
            return whole ? [heading.id] : [];
        });
        return { section, contains };
    }

    // the index of the next heading at `depth` or shallower after `at`
    private stopAfter(at: number, depth: number): number {
        const stop = this.blocks.findIndex(
            (block, index) => index > at && block.heading !== undefined && block.heading.depth <= depth
        );
        return stop === -1 ? this.blocks.length : stop;
    }

    // the blocks from `from` up to `stop`, cut to maxChars. the first block always prints
    private printed(from: number, stop: number): Printed {
        const first = this.blocks[from];
        if (first === undefined || from >= stop) return { section: { markdown: '', truncated: false }, end: from };

        let end = from + 1;
        while (end < stop && (this.blocks[end]?.end ?? Infinity) - first.start <= this.maxChars) end++;
        // a cut that ends on a heading would print the heading without its text
        while (end < stop && end - 1 > from && this.blocks[end - 1]?.heading !== undefined) end--;

        const last = this.blocks[end - 1] ?? first;
        return { section: { markdown: this.body.slice(first.start, last.end), truncated: end < stop }, end };
    }
}
