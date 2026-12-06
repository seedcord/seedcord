import { guideAnchor } from '@seedcord/docs-search';

import type { HeadingSection, PageSections } from '#lib/pageSections';
import type { GuideHit, SectionedHit, SectionText } from '@seedcord/docs-search';

type AnchoredHit = ReturnType<typeof guideAnchor> & { hit: GuideHit };

// when one hit's section contains another hit's whole section, the answer keeps only the outer hit
export class SectionedHits {
    private readonly subsections = new Map<HeadingSection, ReadonlySet<string>>();

    private constructor(
        private readonly anchored: readonly AnchoredHit[],
        private readonly loaded: ReadonlyMap<string, PageSections>
    ) {}

    static async load(
        hits: readonly GuideHit[],
        read: (page: string) => Promise<PageSections>
    ): Promise<SectionedHits> {
        const anchored = hits.map((hit) => ({ hit, ...guideAnchor(hit.path) }));
        const pages = [...new Set(anchored.map(({ page }) => page))];
        const loaded = await Promise.all(pages.map(async (page) => [page, await read(page)] as const));
        return new SectionedHits(anchored, new Map(loaded));
    }

    // the outer hit keeps the better rank of the two
    answer(): SectionedHit[] {
        const answer = new Map<AnchoredHit, SectionedHit>();
        for (const anchored of this.anchored) {
            const shown = this.outermost(anchored);
            if (!answer.has(shown)) answer.set(shown, { ...shown.hit, section: this.textOf(shown) });
        }
        return [...answer.values()];
    }

    private outermost(anchored: AnchoredHit): AnchoredHit {
        const container = this.containerOf(anchored);
        return container === undefined ? anchored : this.outermost(container);
    }

    private containerOf({ page, id }: AnchoredHit): AnchoredHit | undefined {
        if (id === undefined) return undefined;
        return this.anchored.find(
            (other) => other.page === page && other.id !== undefined && this.subsectionsOf(page, other.id).has(id)
        );
    }

    private subsectionsOf(page: string, id: string): ReadonlySet<string> {
        const heading = this.headingOf(page, id);
        const subsections = this.subsections.get(heading) ?? new Set(heading.wholeSubsections);
        this.subsections.set(heading, subsections);
        return subsections;
    }

    private textOf({ page, id }: AnchoredHit): SectionText {
        return id === undefined ? this.sectionsOf(page).intro : this.headingOf(page, id).section;
    }

    private sectionsOf(page: string): PageSections {
        const sections = this.loaded.get(page);
        if (sections === undefined) throw new Error(`${page} is missing from the loaded sections`);
        return sections;
    }

    private headingOf(page: string, id: string): HeadingSection {
        const heading = this.sectionsOf(page).headings[id];
        if (heading === undefined) throw new Error(`${page}#${id} is missing from the page's sections file`);
        return heading;
    }
}
