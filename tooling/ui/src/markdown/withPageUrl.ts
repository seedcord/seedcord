import { visit } from 'unist-util-visit';

import { offsetsOf, parseTwin } from './twinBlocks';

const SECTION_LINK = '](#';

/** Adds the page's url to `#section` links since they only work on their own page. */
export function withPageUrl(markdown: string, pageUrl: string): string {
    const sectionStarts: number[] = [];
    visit(parseTwin(markdown), 'link', (link) => {
        if (!link.url.startsWith('#')) return;
        sectionStarts.push(markdown.lastIndexOf(SECTION_LINK, offsetsOf(link).end) + SECTION_LINK.indexOf('#'));
    });
    return sectionStarts.reduceRight((text, at) => text.slice(0, at) + pageUrl + text.slice(at), markdown);
}
