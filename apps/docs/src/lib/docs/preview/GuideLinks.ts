import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { SymbolRef } from '@seedcord/docs-engine/client';
import { PREVIEW_EMOJI } from '@seedcord/ui/cards';
import { twinBlocks } from '@seedcord/ui/markdown';
import { GUIDE } from '@seedcord/ui/site';
import { once } from 'es-toolkit/function/once';
import { sumBy } from 'es-toolkit/math/sumBy';
import { takeWhile } from 'es-toolkit/array/takeWhile';
import { frontmatter } from 'fumadocs-core/content/md/frontmatter';
import { visit } from 'unist-util-visit';

import { readmeSection } from './readmeSection';

import type { PreviewLink } from '@seedcord/ui/cards';
import type { TwinBlock } from '@seedcord/ui/markdown';

const MAX_LINKS = 2;

// picked by checking the matches for every symbol in the guide. with lower minimums, a page that only uses a symbol
// gets linked too
const MIN_SHARE_OF_TOP_PAGE = 0.85;
const MENTIONED = { count: 3, shareOfGuide: 0.25 };
const UNMENTIONED = { count: 5, shareOfGuide: 0.5 };

interface PageUse {
    link: PreviewLink;
    count: number;
    inHeading: boolean;
    inIntro: boolean;
}

// one key for all three because gateway and http re-export core
const symbolKey = (pkg: string, symbol: string): string =>
    `${pkg === 'gateway' || pkg === 'http' ? 'core' : pkg}/${symbol}`;

function teaches({ count, inHeading, inIntro }: PageUse, top: number, total: number): boolean {
    if (count < top * MIN_SHARE_OF_TOP_PAGE) return false;
    if (inHeading && inIntro) return true;
    const min = inHeading || inIntro ? MENTIONED : UNMENTIONED;
    return count >= min.count && count >= total * min.shareOfGuide;
}

function titleOf(file: string, data: unknown): string {
    if (typeof data === 'object' && data !== null && 'title' in data && typeof data.title === 'string') {
        return data.title;
    }
    throw new Error(`The guide page ${file} doesn't have a title.`);
}

function urlOf(file: string): string {
    const page = file.replace(/\.mdx$/, '').replace(/(^|\/)index$/, '');
    return GUIDE.at(page === '' ? '/' : `/${page}/`);
}

function linkedSymbols(blocks: readonly TwinBlock[]): Map<string, string> {
    const names = new Map<string, string>();
    for (const { node } of blocks) {
        visit(node, 'link', ({ url }) => {
            const ref = SymbolRef.fromUrl(url);
            if (typeof ref !== 'string' && !ref.isPackage) names.set(symbolKey(ref.pkg, ref.owner), ref.owner);
        });
    }
    return names;
}

function codeOf(blocks: readonly TwinBlock[]): string {
    const code: string[] = [];
    for (const { node } of blocks) {
        visit(node, (child) => {
            if (child.type === 'code' || child.type === 'inlineCode') code.push(child.value);
        });
    }
    return code.join('\n');
}

export class GuideLinks {
    static readonly load = once(() => GuideLinks.read(path.resolve(process.cwd(), '../guide/content/docs')));

    private readonly pages = new Map<string, PreviewLink>();
    private readonly uses = new Map<string, PageUse[]>();

    /** Takes each page's path under the guide's content folder, with its MDX. */
    constructor(sources: Iterable<readonly [file: string, mdx: string]>) {
        for (const [file, mdx] of sources) this.add(file, mdx);
    }

    private static async read(folder: string): Promise<GuideLinks> {
        const files = await readdir(folder, { recursive: true });
        const pages = files.filter((file) => file.endsWith('.mdx')).sort();
        return new GuideLinks(
            await Promise.all(
                pages.map(async (file) => [file, await readFile(path.join(folder, file), 'utf8')] as const)
            )
        );
    }

    /** The pages that teach a symbol, best first. A page that only mentions it isn't in the list. */
    forSymbol(pkg: string, symbol: string): PreviewLink[] {
        const uses = this.uses.get(symbolKey(pkg, symbol)) ?? [];
        const top = Math.max(...uses.map(({ count }) => count));
        const total = sumBy(uses, ({ count }) => count);
        return uses
            .filter((use) => teaches(use, top, total))
            .sort((a, b) => b.count - a.count)
            .slice(0, MAX_LINKS)
            .map(({ link }) => link);
    }

    /** The first guide page that a README's Usage section links. */
    forReadme(readme: string): PreviewLink[] {
        const links: PreviewLink[] = [];
        for (const { node } of readmeSection(readme, 'Usage')) {
            visit(node, 'link', ({ url }) => {
                const link = this.pages.get(`${url.replace(/\/$/, '')}/`);
                if (link) links.push(link);
            });
        }
        return links.slice(0, 1);
    }

    private add(file: string, mdx: string): void {
        const { data, content } = frontmatter(mdx);
        const title = titleOf(file, data);
        const link = { emoji: PREVIEW_EMOJI.guide, label: title, url: urlOf(file), description: 'in the guide' };
        this.pages.set(link.url, link);

        const blocks = twinBlocks(content);
        const code = codeOf(blocks);
        const headings = [title, ...blocks.flatMap(({ heading }) => heading?.text ?? [])];
        const inIntro = linkedSymbols(takeWhile(blocks, ({ heading }) => heading?.depth !== 2));
        for (const [key, name] of linkedSymbols(blocks)) {
            const word = new RegExp(String.raw`(?<![\w-])${RegExp.escape(name)}(?![\w-])`);
            const uses = this.uses.get(key) ?? [];
            uses.push({
                link,
                count: code.split(word).length - 1,
                inHeading: headings.some((heading) => word.test(heading)),
                inIntro: inIntro.has(key)
            });
            this.uses.set(key, uses);
        }
    }
}
