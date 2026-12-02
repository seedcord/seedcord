import { guideAnchor } from '@seedcord/docs-search';

import type { PageSections } from '#lib/pageSections';
import type { GuideHit } from '@seedcord/docs-search';

interface AnchoredHit {
    hit: GuideHit;
    page: string;
    id: string | undefined;
}

/** Adds each hit's section text. When one hit's section prints another hit's text, the answer keeps only the outer hit. */
export class SectionedHits {
    private readonly anchored: AnchoredHit[];

    constructor(
        hits: readonly GuideHit[],
        private readonly pages: ReadonlyMap<string, PageSections>
    ) {
        this.anchored = hits.map((hit) => ({ hit, ...guideAnchor(hit.path) }));
    }

    // a folded hit lends its rank to the hit that prints it
    answer(): GuideHit[] {
        const answer = new Map<AnchoredHit, GuideHit>();
        for (const anchored of this.anchored) {
            const shown = this.outermost(anchored);
            if (!answer.has(shown)) answer.set(shown, this.withText(shown));
        }
        return [...answer.values()];
    }

    private outermost(anchored: AnchoredHit): AnchoredHit {
        const container = this.containerOf(anchored);
        return container === undefined ? anchored : this.outermost(container);
    }

    private containerOf({ page, id }: AnchoredHit): AnchoredHit | undefined {
        const headings = this.pages.get(page)?.headings;
        if (headings === undefined || id === undefined) return undefined;

        return this.anchored.find(
            (other) =>
                other.page === page && other.id !== undefined && headings[other.id]?.contains.includes(id) === true
        );
    }

    private withText({ hit, page, id }: AnchoredHit): GuideHit {
        const sections = this.pages.get(page);
        if (sections === undefined) throw new Error(`${page} is missing from the loaded sections`);

        const section = id === undefined ? sections.intro : sections.headings[id]?.section;
        return section === undefined ? hit : { ...hit, section };
    }
}
