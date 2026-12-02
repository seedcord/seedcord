import { errorCodeQuestion, guideAnchor, QUESTION_LENGTH } from '@seedcord/docs-search';
import { paint } from '@seedcord/errors';
import { TWIN } from '@seedcord/ui/PageAsset';

import { StepsPresenter } from '#core/output/StepsPresenter';

import type { PresenterOutput } from '#core/output/StepsPresenter';
import type { SiteAddress } from '@seedcord/brand';
import type { CodeMentions, GuideResult } from '@seedcord/docs-search';

export const ASK_STEPS = ['search'] as const;
export type AskStep = (typeof ASK_STEPS)[number];

const SHORTENED = `Your text is over ${QUESTION_LENGTH.max} characters, so seedcord ask searched only the start of it.`;

interface GuidePage {
    title: string;
    path: string;
    sections: GuideResult[];
}

export interface AskFormat {
    pageLine: (page: GuidePage, site: SiteAddress) => string;
    sectionHead: (result: GuideResult) => string[];
    continuesAt: (result: GuideResult, page: GuidePage, site: SiteAddress) => string;
    wholeGuide: (site: SiteAddress) => string;
}

const twinOf = (page: GuidePage, site: SiteAddress): string => site.at(TWIN.publicPath(page.path));

export const FOR_PERSON: AskFormat = {
    pageLine: ({ title }) => paint.bold(title),
    sectionHead: ({ heading, url }) => [...(heading === undefined ? [] : [`  ${heading}`]), `  ${paint.sky(url)}`],
    continuesAt: ({ url }) => url,
    wholeGuide: (site) => site.url
};

export const FOR_AGENT: AskFormat = {
    pageLine: (page, site) => `${paint.bold(page.title)}: ${paint.sky(twinOf(page, site))}`,
    sectionHead: ({ heading }) => (heading === undefined ? [] : [`  - ${heading}`]),
    continuesAt: (_result, page, site) => twinOf(page, site),
    wholeGuide: (site) => site.at('llms.txt')
};

// deep enough to sit under a section's heading in both formats
const TEXT_INDENT = '    ';

interface SectionBlock {
    lines: string[];
    hasText: boolean;
}

function pagesOf(results: readonly GuideResult[]): GuidePage[] {
    const pages = new Map<string, GuidePage>();
    for (const result of results) {
        const { page: path } = guideAnchor(result.path);
        const title = result.page === result.tab ? result.page : `${result.page} (${result.tab})`;
        const page = pages.get(path) ?? { title, path, sections: [] };
        if (result.heading === undefined) page.sections.unshift(result);
        else page.sections.push(result);
        pages.set(path, page);
    }
    return [...pages.values()];
}

function codeNotes({ swapped, hints }: CodeMentions): string[] {
    return [
        ...swapped.map(({ code, name }) => paint.italic(`${code} is ${paint.bold(name)}`)),
        ...hints.map(({ code, name }) =>
            paint.italic(
                `${code} is also the error code ${paint.bold(name)}. If you meant that, run: ${paint.bold(`seedcord ask "${errorCodeQuestion(code)}"`)}`
            )
        )
    ];
}

interface AskAnswer {
    codes: CodeMentions;
    shortened: boolean;
    results: readonly GuideResult[];
}

export class AskPresenter extends StepsPresenter<AskStep> {
    constructor(
        output: PresenterOutput<AskStep>,
        private readonly format: AskFormat,
        private readonly site: SiteAddress
    ) {
        super(output);
    }

    public answer({ codes, shortened, results }: AskAnswer): void {
        const notes = [...codeNotes(codes), ...(shortened ? [SHORTENED] : [])];
        const pages = pagesOf(results).map((page) => this.pageLines(page));
        const answer = pages.length > 0 ? pages : [[this.noMatches()]];

        this.output.line();
        for (const block of [notes, ...answer]) {
            if (block.length === 0) continue;
            for (const line of block) this.output.line(line);
            this.output.line();
        }
    }

    // a blank line follows a section that printed text
    private pageLines(page: GuidePage): string[] {
        const blocks = page.sections.map((result) => this.sectionBlock(result, page));
        return [
            this.format.pageLine(page, this.site),
            ...blocks.flatMap((block, index) =>
                blocks[index - 1]?.hasText === true ? ['', ...block.lines] : block.lines
            )
        ];
    }

    private sectionBlock(result: GuideResult, page: GuidePage): SectionBlock {
        const head = this.format.sectionHead(result);
        const { section } = result;
        if (section === undefined || section.markdown === '') return { lines: head, hasText: false };

        const text = section.markdown.split('\n').map((line) => (line === '' ? '' : `${TEXT_INDENT}${line}`));
        const rest = `The section continues at ${paint.sky(this.format.continuesAt(result, page, this.site))}`;
        const restLines = section.truncated ? ['', `${TEXT_INDENT}${paint.italic(rest)}`] : [];
        return { lines: [...head, '', ...text, ...restLines], hasText: true };
    }

    private noMatches(): string {
        return `Nothing in the guide matches. Try a full sentence, or read ${paint.sky(this.format.wholeGuide(this.site))}`;
    }
}
