import { accentColor, markdownLink, PREVIEW_EMOJI, SITE_ACCENT, SITE_LINK } from '@seedcord/ui/cards';
import { pluralize } from '@seedcord/utils/internal';
import { chunk } from 'es-toolkit/array/chunk';
import { sum } from 'es-toolkit/math/sum';
import { sumBy } from 'es-toolkit/math/sumBy';

import { DocsPage } from '#lib/docs/DocsPage';
import { entityPath } from '#lib/docs/entityJsonLd';
import { ENTITY_TONE_HEX } from '#lib/entityColors';
import { canonicalUrl, SITE_DESCRIPTION, SITE_NAME } from '#lib/site';
import { getToneTitle } from '#lib/tonePresentation';

import { discordMarkdown } from './discordMarkdown';
import { frontFolds } from './frontFolds';
import { packageFolds } from './packageFolds';
import { symbolFolds } from './symbolFolds';
import { withEmbedPackageParts } from './withEmbedPackageParts';

import type { CatalogContext } from '#lib/docs/catalog';
import type { ResolvedEntity } from '#lib/docs/resolveEntity';
import type { DocsCatalog, EntityModel, NavigationCategory } from '#lib/docs/types';
import type { OldVersion, PreviewCardProps, PreviewLink, PreviewMenuGroup } from '@seedcord/ui/cards';
import type { VersionPage } from './otherVersions';

// a fourth kind would wrap to a new line on a phone
const KINDS_PER_ROW = 3;
// 3 because discord's menu takes 8 links and the other groups can use 5 of them
const MAX_VERSION_LINKS = 3;

const counted = (count: number, one: string, many?: string): string => `${count} ${pluralize(count, one, many)}`;

function nonZero(parts: readonly [count: number, one: string, many?: string][]): string[] {
    return parts.reduce<string[]>((shown, [count, one, many]) => {
        if (count > 0) shown.push(counted(count, one, many));
        return shown;
    }, []);
}

function entityCounts(entity: EntityModel): string[] {
    switch (entity.kind) {
        case 'class':
        case 'interface': {
            return [
                entity.kind,
                ...nonZero([
                    [entity.constructors.length, 'constructor'],
                    [entity.properties.length, 'property', 'properties'],
                    [entity.methods.length, 'method']
                ])
            ];
        }
        case 'enum': {
            return ['enum', ...nonZero([[entity.members.length, 'member']])];
        }
        case 'function': {
            const [first] = entity.signatures;
            if (entity.signatures.length > 1) return ['function', counted(entity.signatures.length, 'overload')];
            return ['function', ...nonZero([[first?.parameters.length ?? 0, 'parameter']])];
        }
        default: {
            return [entity.kind];
        }
    }
}

const sourceLink = (url: string): PreviewLink => ({ emoji: PREVIEW_EMOJI.github, label: 'Source', url });
const markdownLinks = ({ markdownUrl }: DocsPage): PreviewLink[] =>
    markdownUrl === undefined ? [] : [markdownLink(markdownUrl)];

const versionsGroup = (pages: readonly VersionPage[]): PreviewMenuGroup => ({
    label: 'Other versions',
    links: pages.slice(0, MAX_VERSION_LINKS).map(({ version, path }) => ({
        emoji: PREVIEW_EMOJI.version,
        label: version.isLatest ? `Latest, ${version.label}` : version.label,
        url: canonicalUrl(path)
    }))
});

function oldVersionOf({ entry, version }: CatalogContext, { latestUrl }: DocsPage): OldVersion | undefined {
    const latest = entry.versions.find((candidate) => candidate.isLatest);
    if (version.isLatest || !latest) return undefined;
    return { label: version.label, latest: { label: latest.label, url: latestUrl } };
}

export function docsFrontPreview(catalog: DocsCatalog): PreviewCardProps {
    const symbols = sumBy(catalog, ({ symbolCounts }) => sum([...symbolCounts.values()]));
    return {
        accent: SITE_ACCENT.docs,
        breadcrumb: ['docs'],
        breadcrumbEmoji: PREVIEW_EMOJI.docs,
        title: `${SITE_NAME} reference`,
        body: SITE_DESCRIPTION,
        subtext: [counted(catalog.length, 'package'), counted(symbols, 'symbol')],
        menu: [{ links: [SITE_LINK.home, SITE_LINK.guide, SITE_LINK.github] }],
        folds: frontFolds(catalog)
    };
}

function kindRows(categories: readonly NavigationCategory[]): string {
    const cells = categories.map(({ tone, items }) => {
        const many = getToneTitle(tone).toLowerCase();
        return `${PREVIEW_EMOJI[tone]} ${counted(items.length, tone, many)}`;
    });
    return chunk(cells, KINDS_PER_ROW)
        .map((row) => row.join('  '))
        .join('\n');
}

interface PackagePreviewSource extends CatalogContext {
    // passed in because entry.symbolCounts covers only the latest version
    versionCategories: readonly NavigationCategory[];
    folderUrl: string | undefined;
    readme: string;
    guideLinks: readonly PreviewLink[];
    otherVersions: readonly VersionPage[];
}

export function packagePreview(source: PackagePreviewSource): PreviewCardProps {
    const { entry, version, versionCategories, folderUrl, readme, guideLinks, otherVersions } = source;
    const page = DocsPage.forPackage(entry, version);
    const oldVersion = oldVersionOf(source, page);
    const versions = versionsGroup(otherVersions);
    const npm = `https://www.npmjs.com/package/${entry.manifestName}${oldVersion ? `/v/${version.id}` : ''}`;
    const links: PreviewLink[] = [{ emoji: PREVIEW_EMOJI.npm, label: 'npm', url: npm }];
    if (folderUrl) links.push(sourceLink(folderUrl));

    const base = {
        accent: SITE_ACCENT.docs,
        breadcrumb: ['docs', 'packages', version.label],
        breadcrumbEmoji: PREVIEW_EMOJI.docs,
        title: entry.manifestName,
        body: entry.description
    };
    if (oldVersion) {
        return {
            ...base,
            extraText: kindRows(versionCategories),
            menu: [versions, { links }],
            oldVersion
        };
    }

    const card = {
        ...base,
        menu: [{ links: [...guideLinks, ...links, ...markdownLinks(page)] }, versions]
    };
    if (entry.manifestName === 'discord-component-embed') return withEmbedPackageParts(card);
    return { ...card, folds: packageFolds(readme, versionCategories) };
}

interface SymbolPreviewSource {
    resolved: ResolvedEntity;
    /** Undefined when the latest version doesn't have this symbol. */
    latestPath: string | undefined;
    guideLinks: readonly PreviewLink[];
    otherVersions: readonly VersionPage[];
}

export function symbolPreview(source: SymbolPreviewSource): PreviewCardProps {
    const { resolved, latestPath, guideLinks, otherVersions } = source;
    const { entry, version, entity } = resolved;
    const page = DocsPage.forEntity(entityPath(resolved), entity, version, latestPath);
    const oldVersion = oldVersionOf(resolved, page);
    const summary = entity.summary[0]?.plain;
    const links = [...(entity.sourceUrl ? [sourceLink(entity.sourceUrl)] : []), ...markdownLinks(page)];
    const versions = versionsGroup(otherVersions);

    const card = {
        accent: accentColor(ENTITY_TONE_HEX[entity.kind].dark),
        breadcrumb: ['docs', entry.manifestName, version.label],
        breadcrumbEmoji: PREVIEW_EMOJI.docs,
        title: entity.name,
        titleEmoji: PREVIEW_EMOJI[entity.kind],
        body: summary ? discordMarkdown(summary) : page.card.description,
        subtext: entityCounts(entity)
    };
    // no guide links here because the guide covers only the latest version
    if (oldVersion) return { ...card, menu: [{ links }, versions], oldVersion };
    return {
        ...card,
        menu: [{ links: [...guideLinks, ...links] }, versions],
        folds: symbolFolds(entity, page.url)
    };
}
