import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading';
import { toString } from 'mdast-util-to-string';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import type { Nodes, Root, RootContent } from 'mdast';

// uses remarkHeading because the page makes its heading ids with the same plugin
const parser = unified().use(remarkParse).use(remarkHeading, { generateToc: false });

export interface TwinHeading {
    id: string;
    depth: number;
    text: string;
}

export interface TwinBlock {
    node: RootContent;
    start: number;
    end: number;
    heading?: TwinHeading;
}

export function offsetsOf(node: Nodes): { start: number; end: number } {
    const { start, end } = node.position ?? {};
    if (start?.offset === undefined || end?.offset === undefined) throw new Error('remark-parse left a node unplaced');
    return { start: start.offset, end: end.offset };
}

function blockOf(node: RootContent): TwinBlock {
    const block = { node, ...offsetsOf(node) };
    if (node.type !== 'heading') return block;

    const id = node.data?.hProperties?.id;
    if (typeof id !== 'string') throw new TypeError('remarkHeading left a heading without an id');
    return { ...block, heading: { id, depth: node.depth, text: toString(node) } };
}

export const parseTwin = (markdown: string): Root => parser.parse(markdown);

/** The top-level blocks of a page's Markdown copy, with their offsets in it. */
export function twinBlocks(markdown: string): TwinBlock[] {
    return parser.runSync(parseTwin(markdown)).children.map(blockOf);
}
