import { MediaGallery, MediaGalleryItem, TextDisplay } from 'discord-component-embed';
import { toString } from 'mdast-util-to-string';

import { offsetsOf, twinBlocks } from '#src/markdown/twinBlocks';

import { textFold } from './LinkPreview';

import type { TwinBlock, TwinHeading } from '#src/markdown/twinBlocks';
import type { PreviewFold } from './LinkPreview';

const OPENING_MAX_CHARS = 200;
// one less than discord's limit of 10 because the last item links the other sections
const MAX_OPEN = 9;

interface Section {
    heading: TwinHeading;
    opening: string | undefined;
    picture: string | undefined;
}

function pictureIn({ node }: TwinBlock): string | undefined {
    if (node.type !== 'paragraph') return undefined;
    return node.children.find((child) => child.type === 'image')?.url;
}

function openingOf(block: TwinBlock | undefined, markdown: string): string | undefined {
    if (block?.node.type !== 'paragraph' || pictureIn(block) !== undefined) return undefined;
    // a table is also a paragraph here because the parser doesn't have the table extension
    if (markdown[block.start] === '|') return undefined;

    let opening = '';
    let left = OPENING_MAX_CHARS;
    for (const node of block.node.children) {
        const { start, end } = offsetsOf(node);
        const source = markdown.slice(start, end).replaceAll('\n', ' ');
        const { length } = toString(node);
        if (length > left) {
            // half of a link or a code span isn't valid markdown
            const fits = node.type === 'text' ? source.slice(0, source.lastIndexOf(' ', left) + 1) : '';
            return `${(opening + fits).trimEnd().replace(/[.,:;]$/, '')}…`;
        }
        opening += source;
        left -= length;
    }
    return opening.replace(/:$/, '.');
}

function sectionsOf(markdown: string, pictures: boolean): Section[] {
    const blocks = twinBlocks(markdown);
    const starts = blocks.flatMap(({ heading }, at) => (heading?.depth === 2 ? [{ heading, at }] : []));
    return starts.map(({ heading, at }, index) => {
        const content = blocks.slice(at + 1, starts[index + 1]?.at);
        return {
            heading,
            opening: openingOf(content[0], markdown),
            picture: pictures ? content.map(pictureIn).find((url) => url !== undefined) : undefined
        };
    });
}

interface SectionFoldOptions {
    pictures?: boolean;
}

/**
 * Makes a fold for each `##` section of a page's Markdown copy. The first set opens as many sections as it can.
 * Each set after it opens one fewer. The last fold of a set links the sections that the set doesn't open.
 */
export function sectionFolds(
    markdown: string,
    pageUrl: string,
    { pictures = false }: SectionFoldOptions = {}
): PreviewFold[][] {
    const sections = sectionsOf(markdown, pictures);
    if (sections.length === 0) return [];

    const urlOf = ({ heading }: Section): string => `${pageUrl}#${heading.id}`;
    const openFold = (section: Section): PreviewFold => ({
        label: section.heading.text,
        content: (
            <>
                {section.picture !== undefined ? (
                    <MediaGallery>
                        <MediaGalleryItem url={section.picture} />
                    </MediaGallery>
                ) : null}
                <TextDisplay>
                    {[section.opening, `[Keep reading](${urlOf(section)})`]
                        .filter((line) => line !== undefined)
                        .join('\n')}
                </TextDisplay>
            </>
        )
    });
    const linksFold = (label: string, rest: readonly Section[]): PreviewFold =>
        textFold(label, rest.map((section) => `- [${section.heading.text}](${urlOf(section)})`).join('\n'));

    const opens = sections.filter(({ opening, picture }) => opening !== undefined || picture !== undefined);
    const most = Math.min(opens.length, MAX_OPEN);
    return Array.from({ length: most + 1 }, (_, fewer) => {
        const opened = new Set(opens.slice(0, most - fewer));
        const rest = sections.filter((section) => !opened.has(section));
        const folds = Array.from(opened, openFold);
        if (rest.length > 0) folds.push(linksFold(opened.size > 0 ? 'Also on this page' : 'On this page', rest));
        return folds;
    });
}
