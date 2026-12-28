import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

import { slugifySegment, SymbolRef } from '@seedcord/docs-engine/client';
import { PRODUCTION_SITES } from '@seedcord/brand';
import { PageAsset, TWIN } from '@seedcord/ui/site';
import { remarkGfm } from 'fumadocs-core/mdx-plugins/remark-gfm';
import { remarkHeading } from 'fumadocs-core/mdx-plugins/remark-heading';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

import { redirectFor } from '#lib/redirects';

import type { Nodes, Root } from 'mdast';

type MemberAnchorsBySymbol = Record<string, readonly string[]>;

interface GuideSite {
    sources: ReadonlyMap<string, string>;
    anchors: ReadonlyMap<string, ReadonlySet<string>>;
    files: ReadonlySet<string>;
    docsFiles: ReadonlySet<string>;
    symbolsByPackage: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>;
}

interface Target {
    url: string;
    line: number;
}

const GUIDE_ROOT = path.resolve(import.meta.dirname, '..');
const DOCS_ROOT = path.resolve(GUIDE_ROOT, '../docs');
const CONTENT_DIR = path.join(GUIDE_ROOT, 'content/docs');
// vp run docs:local writes these from this checkout. an unpublished symbol passes here
const ARTIFACTS_DIR = path.resolve(GUIDE_ROOT, '../../generated/artifacts');

const FRONTMATTER = /^---\n[\s\S]*?\n---\n/;
const URL_SCHEME = /^[a-z][a-z\d+.-]*:/i;

const processor = unified().use(remarkParse).use(remarkMdx).use(remarkGfm).use(remarkHeading, { generateToc: false });

function routeOf(file: string): string {
    const route = `/${file.replace(/\.mdx$/, '')}`.replace(/\/index$/, '');
    return route === '' ? '/' : route;
}

async function urlPathsUnder(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { recursive: true });
    return entries.map((file) => file.split(path.sep).join('/'));
}

// next serves a route handler at its folder's path, without the (group) folders
async function routePaths(appDir: string): Promise<string[]> {
    const urlPaths = await urlPathsUnder(appDir);
    return urlPaths
        .filter((file) => /(^|\/)route\.tsx?$/.test(file))
        .map((file) => file.split('/').slice(0, -1))
        .map((folders) => `/${folders.filter((folder) => !folder.startsWith('(')).join('/')}`);
}

async function servedFiles(appRoot: string): Promise<string[]> {
    const [publicFiles, routes] = await Promise.all([
        urlPathsUnder(path.join(appRoot, 'public')),
        routePaths(path.join(appRoot, 'src/app'))
    ]);
    return [...publicFiles.map((file) => `/${file}`), ...routes];
}

export async function readGuidePages(): Promise<Map<string, string>> {
    const urlPaths = await urlPathsUnder(CONTENT_DIR);
    const files = urlPaths.filter((file) => file.endsWith('.mdx'));
    const pages = await Promise.all(
        files.map(async (file) => [routeOf(file), await readFile(path.join(CONTENT_DIR, file), 'utf8')] as const)
    );
    return new Map(pages);
}

// blank lines keep every line number the same as in the file
function parse(source: string): Root {
    const body = source.replace(FRONTMATTER, (frontmatter) => '\n'.repeat(frontmatter.split('\n').length - 1));
    return processor.runSync(processor.parse(body));
}

function children(node: Nodes): Nodes[] {
    return 'children' in node ? node.children : [];
}

function anchorsOf(tree: Root): Set<string> {
    const anchors = new Set<string>();
    const visit = (node: Nodes): void => {
        const id = node.type === 'heading' ? node.data?.hProperties?.id : undefined;
        if (typeof id === 'string') anchors.add(id);
        children(node).forEach(visit);
    };
    visit(tree);
    return anchors;
}

export const pageAnchors = (source: string): Set<string> => anchorsOf(parse(source));

function targetsOf(tree: Root): Target[] {
    const targets: Target[] = [];
    const visit = (node: Nodes): void => {
        if (node.type === 'link' || node.type === 'image' || node.type === 'definition') {
            targets.push({ url: node.url, line: node.position?.start.line ?? 0 });
        }
        children(node).forEach(visit);
    };
    visit(tree);
    return targets;
}

export function siteFrom(input: {
    pages: Record<string, string>;
    files: readonly string[];
    docsFiles: readonly string[];
    symbols: Record<string, MemberAnchorsBySymbol>;
}): GuideSite {
    const sources = new Map(Object.entries(input.pages));
    return {
        sources,
        anchors: new Map(sources.entries().map(([route, source]) => [route, pageAnchors(source)] as const)),
        files: new Set(input.files),
        docsFiles: new Set(input.docsFiles),
        symbolsByPackage: new Map(
            Object.entries(input.symbols).map(([pkg, symbols]) => [
                pkg,
                new Map(Object.entries(symbols).map(([slug, members]) => [slug, new Set(members)] as const))
            ])
        )
    };
}

const isFile = (target: string): boolean => path.extname(target) !== '';

function withoutTrailingSlash(route: string): string {
    return route.length > 1 && route.endsWith('/') ? route.slice(0, -1) : route;
}

function pageProblem(site: GuideSite, route: string, url: string): string | null {
    const [pathPart = ''] = url.split(/[?#]/);
    const hashAt = url.indexOf('#');
    const anchor = hashAt === -1 ? '' : url.slice(hashAt + 1);
    const target = pathPart === '' ? route : withoutTrailingSlash(pathPart);

    const moved = redirectFor(target);
    if (moved !== undefined) return `moved to ${moved}`;

    const twinOf = TWIN.pageSegments(target.split('/').filter(Boolean));
    if (twinOf !== undefined) {
        return site.sources.has(`/${twinOf.join('/')}`) ? null : 'is the twin of a page that does not exist';
    }
    if (isFile(target)) return site.files.has(target) ? null : 'is not a file the guide serves';

    const anchors = site.anchors.get(target);
    if (anchors === undefined) return 'is not a guide page';
    if (anchor !== '' && !anchors.has(anchor)) return `has no heading with the id ${anchor}`;
    return null;
}

function refProblem(site: GuideSite, url: string): string | null {
    const ref = SymbolRef.fromUrl(url);
    if (typeof ref === 'string') return ref;

    const { pkg, owner, member } = ref;
    const symbols = site.symbolsByPackage.get(pkg);
    if (symbols === undefined) return 'points at a package the reference site does not list';
    if (ref.isPackage) return null;

    const anchors = symbols.get(slugifySegment(owner));
    if (anchors === undefined) return `is not a symbol the reference site documents for ${pkg}`;

    return member === undefined || anchors.has(slugifySegment(member)) ? null : `has no member ${member} on ${owner}`;
}

function docsUrlProblem(site: GuideSite, url: string): string | null {
    const target = new URL(url).pathname.slice(PRODUCTION_SITES.docs.path.length);
    // a page's .md and .png copies count as the page because the docs site builds them from that page
    if (!isFile(target) || PageAsset.forPath(target) !== undefined) {
        return 'is a reference page by its url. Write it as ref:<package>/<Symbol>';
    }
    return site.docsFiles.has(target) ? null : 'is not a file the reference site serves';
}

function problemWith(site: GuideSite, route: string, url: string): string | null {
    if (SymbolRef.isRefUrl(url)) return refProblem(site, url);
    if (url.startsWith(`${PRODUCTION_SITES.docs.url}/`)) return docsUrlProblem(site, url);
    if (url.startsWith('#') || (url.startsWith('/') && !url.startsWith('//'))) return pageProblem(site, route, url);
    if (url.startsWith('//') || URL_SCHEME.test(url)) return null;
    return 'is relative. Write it from the site root, like /checks/cooldown';
}

export function brokenLinks(site: GuideSite, route: string, source: string): string[] {
    return targetsOf(parse(source)).reduce<string[]>((problems, { url, line }) => {
        const problem = problemWith(site, route, url);
        if (problem !== null) problems.push(`${route}:${line} ${url} ${problem}`);
        return problems;
    }, []);
}

interface ArtifactIndex {
    pathTemplates: { stable: string; prerelease: string };
    packages: Record<string, { stable: { latest: string } | null; prerelease: { latest: string } | null }>;
}

// a member's slug is its owner's slug, a slash, then the anchor on the owner's page
interface ProjectFile {
    root: { children: { slug: string; children?: { slug: string }[] }[] };
}

async function readJson<Shape>(file: string): Promise<Shape> {
    try {
        return JSON.parse(await readFile(file, 'utf8')) as Shape;
    } catch (error) {
        throw new Error(`the link gate reads ${file}. Run vp run docs:local from the repo root first.`, {
            cause: error
        });
    }
}

// /latest on the reference site serves the stable head, or the prerelease head before a stable release
async function readSymbols(): Promise<Record<string, MemberAnchorsBySymbol>> {
    const index = await readJson<ArtifactIndex>(path.join(ARTIFACTS_DIR, 'index.json'));
    const entries = await Promise.all(
        Object.entries(index.packages).map(async ([folder, { stable, prerelease }]) => {
            const channel = stable ? 'stable' : 'prerelease';
            const version = stable?.latest ?? prerelease?.latest ?? '';
            const relative = index.pathTemplates[channel].replace('{name}', folder).replace('{version}', version);
            const project = await readJson<ProjectFile>(path.join(ARTIFACTS_DIR, relative));
            const symbols = project.root.children.map(({ slug, children = [] }) => [
                slug,
                children.map((member) => member.slug.slice(member.slug.lastIndexOf('/') + 1))
            ]);
            return [folder, Object.fromEntries(symbols)] as const;
        })
    );
    return Object.fromEntries(entries);
}

export async function loadGuideSite(): Promise<GuideSite> {
    const [pages, files, docsFiles, symbols] = await Promise.all([
        readGuidePages(),
        servedFiles(GUIDE_ROOT),
        servedFiles(DOCS_ROOT),
        readSymbols()
    ]);

    return siteFrom({ pages: Object.fromEntries(pages), files, docsFiles, symbols });
}
