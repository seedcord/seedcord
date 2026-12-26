import { PRODUCTION_SITES } from '@seedcord/brand';
import { GUIDE } from '@seedcord/ui';
import { ogPageCardAlt } from '@seedcord/ui/cards/OgCard';
import { CARD, TWIN } from '@seedcord/ui/site/PageAsset';

import { withTrailingSlash } from './trailingSlash';

import type { Metadata, MetadataRoute } from 'next';

export const SITE_URL = GUIDE.url;
export const SITE_NAME = 'seedcord guide';
export const SITE_DESCRIPTION = 'The guide to building Discord bots with seedcord.';
export { HOME_URL, REPO_URL } from '@seedcord/ui';

// run the docs app on 3001 next to the guide to check docs links in dev mode
const { docs } = PRODUCTION_SITES;
const DOCS_FALLBACK = process.env.NODE_ENV === 'development' ? `http://localhost:3001${docs.path}` : docs.url;

export const DOCS_URL = process.env.NEXT_PUBLIC_DOCS_URL ?? DOCS_FALLBACK;

const OG_IMAGE_W = 1200;
const OG_IMAGE_H = 630;

export function canonicalUrl(path: string): string {
    return GUIDE.at(withTrailingSlash(path));
}

function ogImageUrl(path: string): string {
    return canonicalUrl(CARD.publicPath(path));
}

export interface SitemapPage {
    url: string;
    path: string;
    data: { lastModified?: Date | undefined };
}

const ROOT_PRIORITY = 1;
const TAB_PRIORITY = 0.8;
const PAGE_PRIORITY = 0.6;

function priorityOf(filePath: string): number {
    if (filePath === 'index.mdx') return ROOT_PRIORITY;
    return filePath.endsWith('/index.mdx') || !filePath.includes('/') ? TAB_PRIORITY : PAGE_PRIORITY;
}

export function sitemapEntries(pages: readonly SitemapPage[]): MetadataRoute.Sitemap {
    return pages.map(({ url, path, data }) => ({
        url: canonicalUrl(url),
        ...(data.lastModified && { lastModified: data.lastModified }),
        changeFrequency: 'weekly' as const,
        priority: priorityOf(path)
    }));
}

export interface PageMetadataOptions {
    title: string;
    description?: string | undefined;
    path: string;
    /** The pill the og route draws on this page's card. */
    pill: string;
}

export const isFrontPage = (path: string): boolean => path === '/';
const FRONT_PAGE_TITLE = `${SITE_NAME} · build typed Discord bots`;

// the front page's frontmatter title is its sidebar label, "Start here"
export function shownTitle(path: string, title: string): string {
    return isFrontPage(path) ? SITE_NAME : title;
}

export function markdownUrl(path: string): string {
    return canonicalUrl(TWIN.publicPath(path));
}

export function pageMetadata({ title, description, path, pill }: PageMetadataOptions): Metadata {
    const url = canonicalUrl(path);
    const summary = description ?? SITE_DESCRIPTION;
    const alt = ogPageCardAlt({ pill, name: title, meta: [] });
    const images = [{ url: ogImageUrl(path), width: OG_IMAGE_W, height: OG_IMAGE_H, alt }];
    const heading = isFrontPage(path) ? FRONT_PAGE_TITLE : title;

    return {
        title: isFrontPage(path) ? { absolute: FRONT_PAGE_TITLE } : title,
        description: summary,
        alternates: { canonical: url, types: { 'text/markdown': markdownUrl(path) } },
        openGraph: { type: 'article', siteName: SITE_NAME, url, title: heading, description: summary, images },
        twitter: { card: 'summary_large_image', title: heading, description: summary, images }
    };
}
