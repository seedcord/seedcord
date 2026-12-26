import {
    editLink,
    markdownLink,
    PREVIEW_EMOJI,
    PreviewButton,
    SITE_ACCENT,
    SITE_LINK,
    textFold
} from '@seedcord/ui/cards/LinkPreview';
import { readingMinutes, readTimeLabel } from '@seedcord/ui/markdown/readingTime';
import { sectionFolds } from '@seedcord/ui/cards/sectionFolds';
import { Section, TextDisplay } from 'discord-component-embed';

import { neighboursOf } from '#lib/neighbours';
import { editUrl } from '#lib/pageActions';
import { canonicalUrl, isFrontPage, markdownUrl, shownTitle, SITE_DESCRIPTION } from '#lib/site';

import type { OrderedPage } from '#lib/neighbours';
import type { GuidePage } from '#lib/pageActions';
import type { PreviewCardProps, PreviewFold, PreviewLink } from '@seedcord/ui/cards/LinkPreview';

interface GuidePreviewSource {
    page: GuidePage & { data: { description?: string | undefined } };
    order: readonly OrderedPage[];
    twinMarkdown: string;
}

type PageParts = Pick<PreviewCardProps, 'breadcrumb' | 'menu' | 'subtext' | 'folds'>;

export function guidePreview(source: GuidePreviewSource): PreviewCardProps {
    const { page } = source;
    return {
        accent: SITE_ACCENT.guide,
        breadcrumbEmoji: PREVIEW_EMOJI.guide,
        title: shownTitle(page.url, page.data.title),
        body: page.data.description ?? SITE_DESCRIPTION,
        ...(isFrontPage(page.url) ? frontParts(source) : pageParts(source))
    };
}

function pageParts({ page, order, twinMarkdown }: GuidePreviewSource): PageParts {
    const here = order.find((entry) => entry.href === page.url);
    const tabPages = order.filter((entry) => entry.tab === here?.tab);
    const { next } = neighboursOf(order, page.url);

    const breadcrumb = ['guide'];
    if (here) breadcrumb.push(here.tab);
    if (here?.group !== undefined && here.group !== page.data.title) breadcrumb.push(here.group);

    const subtext = [readTimeLabel(readingMinutes(twinMarkdown))];
    if (here) subtext.unshift(`${tabPages.indexOf(here) + 1} of ${tabPages.length} in ${here.tab}`);

    const links: PreviewLink[] = [markdownLink(markdownUrl(page.url)), editLink(editUrl(page.path))];
    if (next) {
        const url = canonicalUrl(next.href);
        links.unshift({ emoji: PREVIEW_EMOJI.next, label: next.label, url, description: 'next page' });
    }

    return { breadcrumb, subtext, menu: [{ links }], folds: sectionFolds(twinMarkdown, canonicalUrl(page.url)) };
}

function frontParts({ page, order }: GuidePreviewSource): PageParts {
    return {
        breadcrumb: ['guide'],
        menu: [{ links: [SITE_LINK.home, SITE_LINK.docs, SITE_LINK.github, markdownLink(markdownUrl(page.url))] }],
        folds: [[firstBotFold(order), DISCORDJS_FOLD, topicsFold(order)]]
    };
}

const pageLink = (label: string, href: string): string => `[${label}](${canonicalUrl(href)})`;

const FIRST_BOT_PAGES = ['/gateway-or-http', '/discord-application', '/first-bot', '/core'];

function firstBotFold(order: readonly OrderedPage[]): PreviewFold {
    const steps = FIRST_BOT_PAGES.map((path, at) => {
        const entry = order.find(({ href }) => href === path);
        if (!entry) throw new Error(`The front page's link card links ${path}, but the guide doesn't have that page.`);
        return `${at + 1}. ${pageLink(entry.label, entry.href)}`;
    });
    return textFold('Make your first bot', steps.join('\n'));
}

const DISCORDJS_SWAPS = [
    '- a `switch` on the command name → a `SlashHandler` per command',
    '- a collector on buttons → a `ButtonHandler`',
    '- a `Map` of cooldowns → the `Cooldown` gate',
    '- a deploy-commands script → the bot deploys on start'
].join('\n');

const MIGRATION_LINK: PreviewLink = {
    emoji: PREVIEW_EMOJI.guide,
    label: 'Migration',
    url: canonicalUrl('/coming-from-discordjs')
};

const DISCORDJS_FOLD: PreviewFold = {
    label: 'Coming from discord.js?',
    content: (
        <>
            <TextDisplay>{DISCORDJS_SWAPS}</TextDisplay>
            <Section accessory={<PreviewButton {...MIGRATION_LINK} />}>
                <TextDisplay>
                    On gateway, your client, builders and interactions are still the same discord.js objects.
                </TextDisplay>
            </Section>
        </>
    )
};

function topicsFold(order: readonly OrderedPage[]): PreviewFold {
    const topics = Map.groupBy(order, ({ tab }) => tab)
        .entries()
        .drop(1) // the front page's own tab
        .flatMap(([tab, [first]]) => (first ? [`- ${pageLink(tab, first.href)}`] : []))
        .toArray();
    return textFold('Find a topic', topics.join('\n'));
}
