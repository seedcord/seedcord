import { PageAsset } from '@seedcord/ui/PageAsset';

import type { SectionText } from '@seedcord/docs-search';

export interface HeadingSection {
    section: SectionText;
    // the ids of the smaller headings whose text this section prints
    contains: string[];
}

/** The text of every section on one page, keyed by heading id, as the build writes it for the ask endpoint. */
export interface PageSections {
    intro: SectionText;
    headings: Record<string, HeadingSection>;
}

// parsing 8 twins in the worker took about 130ms of cpu, and a free-plan worker gets 10ms per request
export const PAGE_SECTIONS = new PageAsset('.json', 'api/page-sections');
