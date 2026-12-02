import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import type { SectionText } from '@seedcord/docs-search';
import type { RootContent } from 'mdast';

// a twin heading gets its page heading's id because the page's anchors come from this same plugin
const parser = unified().use(remarkParse).use(remarkHeading, { generateToc: false });

interface Block {
    start: number;
    end: number;
    heading?: { id: string; depth: number };
}

// the block indexes of a section's body, from `from` up to and not including `to`
interface Body {
    from: number;
    to: number;
}

interface TwinSectionsOptions {
    // the most characters a section prints before it stops at a block boundary
    cap: number;
}

function blockOf(node: RootContent): Block {
    const { start, end } = node.position ?? {};
    if (start?.offset === undefined || end?.offset === undefined) throw new Error('remark-parse left a block unplaced');
    if (node.type !== 'heading') return { start: start.offset, end: end.offset };

    // mdast-util-to-hast declares hProperties, and the worker's type program doesn't load it
    const properties: unknown = Reflect.get(node.data ?? {}, 'hProperties');
    const id: unknown =
        typeof properties === 'object' && properties !== null ? Reflect.get(properties, 'id') : undefined;
    if (typeof id !== 'string') throw new Error('remarkHeading left a heading without an id');
    return { start: start.offset, end: end.offset, heading: { id, depth: node.depth } };
}

/** Cuts the sections of one page out of its `.md` twin, keyed by the anchor ids of the page's headings. */
export class TwinSections {
    private readonly blocks: Block[];

    constructor(
        private readonly markdown: string,
        private readonly options: TwinSectionsOptions
    ) {
        const tree = parser.parse(markdown);
        // twinDocument opens with the page title, which the page itself renders without slugging it
        tree.children = tree.children.filter((node) => !(node.type === 'heading' && node.depth === 1));
        parser.runSync(tree);
        this.blocks = tree.children.map(blockOf);
    }

    /** The section under the heading with this id, or the intro above the first heading when `id` is undefined. */
    section(id: string | undefined): SectionText | undefined {
        const body = this.bodyOf(id);
        return body === undefined ? undefined : this.cut(this.blocks.slice(body.from, body.to));
    }

    /** The ids whose section the section of another id in the list already contains. */
    nested(ids: readonly string[]): Set<string> {
        const bodies = ids.flatMap((id) => {
            const body = this.bodyOf(id);
            return body === undefined ? [] : [{ id, heading: body.from - 1, body }];
        });
        const inside = bodies.filter(({ heading }) =>
            bodies.some(({ body }) => body.from <= heading && heading < body.to)
        );
        return new Set(inside.map(({ id }) => id));
    }

    private bodyOf(id: string | undefined): Body | undefined {
        if (id === undefined) return this.bodyAfter(-1, Number.POSITIVE_INFINITY);

        const at = this.blocks.findIndex((block) => block.heading?.id === id);
        const heading = this.blocks[at]?.heading;
        return heading === undefined ? undefined : this.bodyAfter(at, heading.depth);
    }

    // the blocks after index `at`, up to the next heading at `depth` or shallower
    private bodyAfter(at: number, depth: number): Body {
        const stop = this.blocks.findIndex(
            (block, index) => index > at && block.heading !== undefined && block.heading.depth <= depth
        );
        return { from: at + 1, to: stop === -1 ? this.blocks.length : stop };
    }

    private cut(body: readonly Block[]): SectionText {
        const [first] = body;
        if (first === undefined) return { markdown: '', cut: false };

        const fits = body.filter((block, index) => index === 0 || block.end - first.start <= this.options.cap);
        const last = fits.at(-1) ?? first;
        return { markdown: this.markdown.slice(first.start, last.end), cut: fits.length < body.length };
    }
}
