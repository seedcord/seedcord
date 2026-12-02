import type { StructuredData } from 'fumadocs-core/mdx-plugins';
import type { Except } from 'type-fest';

export interface GuideSection {
    path: string;
    tab: string;
    page: string;
    heading?: string;
    text: string;
}

// cut is true when the markdown stops before the end of the section
export interface SectionText {
    markdown: string;
    cut: boolean;
}

// only the ask endpoint sets section, and only for GUIDE_ASK_SECTIONS_PARAM
export type GuideHit = Pick<GuideSection, 'path' | 'tab' | 'page' | 'heading'> & { section?: SectionText };

interface GuideAnchor {
    page: string;
    id: string | undefined;
}

// the reverse of this is guideAnchor
const anchoredPath = (page: string, id: string): string => `${page}#${id}`;

export function guideAnchor(path: string): GuideAnchor {
    const hash = path.indexOf('#');
    return hash === -1 ? { page: path, id: undefined } : { page: path.slice(0, hash), id: path.slice(hash + 1) };
}

export function guideHit({ path, tab, page, heading }: GuideSection): GuideHit {
    return { path, tab, page, ...(heading !== undefined && { heading }) };
}

interface GuidePage {
    path: string;
    tab: string;
    title: string;
    description?: string | undefined;
    structuredData: StructuredData;
}

type Collecting = Except<GuideSection, 'text'> & { lines: string[] };

export function guideSections({ path, tab, title, description, structuredData }: GuidePage): GuideSection[] {
    const intro: Collecting = { path, tab, page: title, lines: description ? [description] : [] };
    const headings = new Map(
        structuredData.headings.map(({ id, content }): [string, Collecting] => [
            id,
            { path: anchoredPath(path, id), tab, page: title, heading: content, lines: [] }
        ])
    );

    for (const { heading, content } of structuredData.contents) {
        const section = heading === undefined ? intro : headings.get(heading);
        if (!section) throw new Error(`${path} has text under #${heading}, a heading its structured data doesn't list`);
        section.lines.push(content);
    }

    return [intro, ...headings.values()].map(({ lines, ...section }) => ({ ...section, text: lines.join('\n') }));
}
