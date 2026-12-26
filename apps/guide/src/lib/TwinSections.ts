import { twinBlocks } from '@seedcord/ui/markdown/twinBlocks';

import type { HeadingSection, PageSections } from '#lib/pageSections';
import type { PageText } from '#lib/pageTwin';
import type { SectionText } from '@seedcord/docs-search';
import type { TwinBlock } from '@seedcord/ui/markdown/twinBlocks';

interface Fitted {
    section: SectionText;
    nextBlock: number;
}

export class TwinSections {
    private readonly blocks: TwinBlock[];

    constructor(
        private readonly page: Pick<PageText, 'description' | 'body'>,
        private readonly maxChars: number
    ) {
        this.blocks = twinBlocks(page.body);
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
        const description = this.page.description ?? '';
        const firstHeading = this.blocks.findIndex((block) => block.heading !== undefined);
        const stop = firstHeading === -1 ? this.blocks.length : firstHeading;
        const { markdown, truncated } = this.fitted(0, stop, this.maxChars - description.length).section;
        return { markdown: [description, markdown].filter((part) => part !== '').join('\n\n'), truncated };
    }

    private headingSection(at: number, depth: number): HeadingSection {
        const { section, nextBlock } = this.fitted(at + 1, this.nextHeadingAtOrAbove(at, depth));
        const wholeSubsections = this.blocks.slice(at + 1, nextBlock).flatMap((block, offset) => {
            const { heading } = block;
            const whole =
                heading !== undefined && this.nextHeadingAtOrAbove(at + 1 + offset, heading.depth) <= nextBlock;
            return whole ? [heading.id] : [];
        });
        return { section, wholeSubsections };
    }

    private nextHeadingAtOrAbove(at: number, depth: number): number {
        const next = this.blocks.findIndex(
            (block, index) => index > at && block.heading !== undefined && block.heading.depth <= depth
        );
        return next === -1 ? this.blocks.length : next;
    }

    private fitted(from: number, stop: number, budget = this.maxChars): Fitted {
        const blocks = this.blocks.slice(from, stop);
        const [first] = blocks;
        if (first === undefined) return { section: { markdown: '', truncated: false }, nextBlock: from };

        // the first text, and any headings above it, print even past the budget
        const firstText = blocks.findIndex((block) => block.heading === undefined);
        const alwaysShown = firstText === -1 ? blocks.length : firstText;
        const over = blocks.findIndex((block, index) => index > alwaysShown && block.end - first.start > budget);
        const kept = over === -1 ? blocks : blocks.slice(0, over);
        // a cut that ends on a heading would print the heading without its text
        const shown =
            over === -1 ? kept : kept.slice(0, kept.findLastIndex((block) => block.heading === undefined) + 1);

        const end = (shown.at(-1) ?? first).end;
        return {
            section: { markdown: this.page.body.slice(first.start, end), truncated: shown.length < blocks.length },
            nextBlock: from + shown.length
        };
    }
}
