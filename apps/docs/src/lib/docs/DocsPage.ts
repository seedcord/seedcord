import { BRAND_COLORS } from '@seedcord/brand';
import { buildPackageBasePath } from '@seedcord/docs-engine/client';
import { ogPageCardAlt } from '@seedcord/ui/cards/OgCard';

import { CARD, TWIN } from '@seedcord/ui/site/PageAsset';
import { plainSummary } from '#lib/docs/plainSummary';
import { ENTITY_TONE_HEX } from '#lib/entityColors';
import {
    canonicalUrl,
    latestPackagePath,
    OG_IMAGE_H,
    OG_IMAGE_W,
    OG_SITE_NAME,
    SITE_DESCRIPTION,
    SITE_NAME
} from '#lib/site';

import type { EntityModel, PackageCatalogEntry, PackageVersionCatalog } from '#lib/docs/types';
import type { OgPageCardProps } from '@seedcord/ui/cards/OgCard';
import type { Metadata } from 'next';
import type { Except } from 'type-fest';

export type DocsCard = Except<OgPageCardProps, 'domain'>;

export function rootCard(): DocsCard {
    return { pill: 'docs', accent: BRAND_COLORS.seedDark, meta: [], name: 'Reference', description: SITE_DESCRIPTION };
}

export function packageCard(entry: PackageCatalogEntry, version: PackageVersionCatalog): DocsCard {
    return {
        pill: 'package',
        accent: BRAND_COLORS.seedDark,
        meta: [version.label],
        name: entry.label,
        description: entry.description
    };
}

export function entityCard(entity: EntityModel, version: PackageVersionCatalog): DocsCard {
    const summary = plainSummary(entity.summary[0]?.plain ?? '');
    return {
        pill: entity.kind,
        accent: ENTITY_TONE_HEX[entity.kind].light,
        meta: [entity.displayPackage, version.label],
        name: entity.name,
        description: summary.length > 0 ? summary : `${entity.name}, a ${entity.kind} in ${entity.displayPackage}.`
    };
}

export function notFoundCard(): DocsCard {
    return {
        pill: '404',
        accent: BRAND_COLORS.seedDark,
        meta: [],
        name: 'Not found',
        description: 'This documentation page does not exist.'
    };
}

const DESCRIPTION_MAX = 160;

function truncate(text: string, max: number): string {
    if (text.length <= max) return text;
    const cut = text.slice(0, max);
    const lastSpace = cut.lastIndexOf(' ');
    return `${cut.slice(0, lastSpace > 0 ? lastSpace : max).trimEnd()}…`;
}

// seedcord and @seedcord/* titles already say seedcord
function titleFor(text: string, packageName: string): string {
    const branded = packageName === SITE_NAME || packageName.startsWith(`@${SITE_NAME}/`);
    return branded ? text : `${text} · ${SITE_NAME}`;
}

interface PageFacts {
    path: string;
    title: string;
    card: DocsCard;
    latestPath: string;
    markdownPath?: string;
    isArticle?: boolean;
    canonicalPath?: string | undefined;
    indexed: boolean;
}

export class DocsPage {
    private constructor(private readonly facts: PageFacts) {}

    get card(): DocsCard {
        return this.facts.card;
    }

    get url(): string {
        return canonicalUrl(this.facts.canonicalPath ?? this.facts.path);
    }

    get latestUrl(): string {
        return canonicalUrl(this.facts.latestPath);
    }

    get markdownUrl(): string | undefined {
        return this.facts.markdownPath === undefined ? undefined : canonicalUrl(this.facts.markdownPath);
    }

    static root(): DocsPage {
        return new DocsPage({
            path: '/',
            title: `${SITE_NAME} API reference`,
            card: rootCard(),
            latestPath: '/',
            canonicalPath: '/',
            indexed: true
        });
    }

    static forPackage(entry: PackageCatalogEntry, version: PackageVersionCatalog): DocsPage {
        const path = buildPackageBasePath(entry.manifestName, version.id);
        const latestPath = latestPackagePath(entry.manifestName);
        return new DocsPage({
            path,
            title: titleFor(`${entry.manifestName} ${version.label}`, entry.manifestName),
            card: packageCard(entry, version),
            latestPath,
            markdownPath: TWIN.publicPath(path),
            canonicalPath: latestPath,
            indexed: true
        });
    }

    static forEntity(
        path: string,
        entity: EntityModel,
        version: PackageVersionCatalog,
        canonicalPath: string | undefined
    ): DocsPage {
        return new DocsPage({
            path,
            title: titleFor(`${entity.name} · ${entity.manifestPackage}`, entity.manifestPackage),
            card: entityCard(entity, version),
            latestPath: canonicalPath ?? latestPackagePath(entity.manifestPackage),
            markdownPath: TWIN.publicPath(path),
            isArticle: true,
            canonicalPath,
            indexed: false
        });
    }

    // Next replaces the whole openGraph and twitter block per route
    metadata(): Metadata {
        const { title, card, latestPath, markdownPath, isArticle, indexed } = this.facts;
        const { url } = this;
        // reduced to plain text because social embeds render markdown and newlines literally
        const description = truncate(plainSummary(card.description), DESCRIPTION_MAX);
        // uses latestPath because the build draws images only for latest pages
        const imageUrl = canonicalUrl(CARD.publicPath(latestPath));
        const images = [{ url: imageUrl, width: OG_IMAGE_W, height: OG_IMAGE_H, alt: ogPageCardAlt(card) }];

        return {
            // the root layout's template would add the site name again
            title: { absolute: title },
            description,
            alternates: {
                canonical: url,
                ...(markdownPath && { types: { 'text/markdown': canonicalUrl(markdownPath) } })
            },
            // google crawls only a few pages of seedcord.org each day, and we want it to crawl the guide
            ...(!indexed && { robots: { index: false, follow: true } }),
            openGraph: {
                type: isArticle ? 'article' : 'website',
                siteName: OG_SITE_NAME,
                url,
                title,
                description,
                images
            },
            twitter: { card: 'summary_large_image', title, description, images: [imageUrl] }
        };
    }
}
