import { PageAsset } from '@seedcord/ui/site/PageAsset';

import type { SectionText } from '@seedcord/docs-search';

export interface HeadingSection {
    section: SectionText;
    wholeSubsections: string[];
}

// the build writes one of these per page for the ask endpoint
export interface PageSections {
    intro: SectionText;
    headings: Record<string, HeadingSection>;
}

export const PAGE_SECTIONS = new PageAsset('.json', 'api/page-sections');
