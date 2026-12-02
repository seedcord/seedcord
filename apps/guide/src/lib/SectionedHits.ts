import { guideAnchor } from '@seedcord/docs-search';

import type { PageSections } from '#lib/pageSections';
import type { GuideHit } from '@seedcord/docs-search';

interface AnchoredHit {
    hit: GuideHit;
    page: string;
    id: string | undefined;
}

/** Puts each hit's section text on it, and folds a hit into the hit whose section prints its text. */
export class SectionedHits {
    private readonly anchored: AnchoredHit[];

    // a page maps to undefined when the build didn't write its sections
    constructor(
        hits: readonly GuideHit[],
        private readonly pages: ReadonlyMap<string, PageSections | undefined>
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
        if (sections === undefined) return hit;

        const section = id === undefined ? sections.intro : sections.headings[id]?.section;
        return section === undefined ? hit : { ...hit, section };
    }
}
