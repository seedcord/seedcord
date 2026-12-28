import {
    codeBlock,
    editLink,
    markdownLink,
    PREVIEW_EMOJI,
    sectionFolds,
    SITE_ACCENT,
    SITE_LINK,
    textFold
} from '@seedcord/ui/cards';
import { readTimeLabel } from '@seedcord/ui/markdown';
import { GUIDE } from '@seedcord/ui/site';
import { MediaGallery, MediaGalleryItem, Section, TextDisplay, Thumbnail } from 'discord-component-embed';

import { BLOG_DESCRIPTION, BLOG_NAME } from '#lib/blog/about';
import { joinList } from '#lib/blog/summary';
import { BLOG_PATH, twinPath } from '#lib/blog/paths';
import { canonicalUrl, CDN_URL, SITE_NAME, SITE_OPENING } from '#lib/site';
import { ERROR_CODE_COUNT, LINT_RULE_COUNT } from '#lib/volume';

import type { PostSummary } from '#lib/blog/summary';
import type { PreviewCardProps, PreviewFold, PreviewLink } from '@seedcord/ui/cards';
import type { ReactElement } from 'react';

const guideLink = (label: string, path: string): string => `[${label}](${GUIDE.at(path)})`;

const homeFold = (label: string, description: string, blocks: readonly string[]): PreviewFold => ({
    ...textFold(label, blocks.join('\n')),
    description
});

const VIDEO_FOLD: PreviewFold = {
    label: 'Watch the intro',
    content: (
        <MediaGallery>
            <MediaGalleryItem url={`${CDN_URL}/assets/seedcord-promo-embed.mp4`} />
        </MediaGallery>
    )
};

const HOME_FOLDS: readonly PreviewFold[] = [
    VIDEO_FOLD,
    homeFold('Typed end to end', 'Slash options, custom ids, and reusable checks', [
        'A typo in an option name is a compile error.',
        codeBlock("const category = this.options.getString('category');\n//    ^?  'books' | 'films'"),
        'Custom ids pack your fields tightly and return them typed.',
        codeBlock(
            [
                "const Ticket = new CustomId('ticket')",
                "    .snowflake('ownerId')",
                "    .oneOf('action', ['close', 'reopen']);"
            ].join('\n')
        ),
        'Checks cover permissions, roles, cooldowns, or your own.',
        codeBlock("@Gated(GuildOnly(), Cooldown('30s'))\n@SlashRoute('search')")
    ]),
    homeFold('Runs on Vite, over gateway or HTTP', 'Hot reload, any Vite plugin, and web pages', [
        '- Hot reload swaps in a handler when you save it.',
        '- Import YAML, SQL, or anything a Vite plugin can load.',
        '- Serve web pages in React, Vue or Svelte.',
        `- Run it over ${guideLink('gateway or http', '/gateway-or-http/')}. Http bots also run on Cloudflare Workers.`
    ]),
    homeFold('Your agent can build, run, and fix your bot', 'All from its terminal', [
        `- ${guideLink('`seedcord ask`', '/tooling/ask/')} finds the right guide page, even from a pasted error.`,
        `- The compiler and ${String(LINT_RULE_COUNT)} lint rules catch mistakes early.`,
        `- ${String(ERROR_CODE_COUNT)} coded errors say what went wrong, where, and how to fix it.`,
        '- `seedcord dev` logs JSON and takes commands, so your agent can run and restart the bot.',
        '- You also get an `AGENTS.md` and a skill to install.'
    ])
];

const BLOG_LINK: PreviewLink = { emoji: PREVIEW_EMOJI.blog, label: 'Blog', url: canonicalUrl(BLOG_PATH) };
const YOUTUBE_LINK: PreviewLink = {
    emoji: PREVIEW_EMOJI.youtube,
    label: 'YouTube',
    url: 'https://youtu.be/aJfnxA7LBC4'
};

export const HOME_PREVIEW = {
    accent: SITE_ACCENT.home,
    title: SITE_NAME,
    titleEmoji: PREVIEW_EMOJI.seedcord,
    body: `${SITE_OPENING}. Hard to get wrong, by you or your agent.`,
    menu: [{ links: [SITE_LINK.guide, SITE_LINK.docs, BLOG_LINK, SITE_LINK.github, YOUTUBE_LINK] }],
    bannerUrl: `${CDN_URL}/assets/banner-2.webp`,
    folds: [HOME_FOLDS]
} satisfies PreviewCardProps;

const BLOG_CRUMB = { accent: SITE_ACCENT.home, breadcrumb: ['blog'], breadcrumbEmoji: PREVIEW_EMOJI.home } as const;

interface PostRowProps {
    post: PostSummary;
    size: 'medium' | 'small';
    eyebrow?: string;
}

function PostRow({ post, size, eyebrow }: PostRowProps): ReactElement {
    const link = `**[${post.title}](${canonicalUrl(post.url)})**\n${post.description}`;
    const text = <TextDisplay>{eyebrow === undefined ? link : `-# ${eyebrow}\n${link}`}</TextDisplay>;
    if (!post.thumbnail) return text;

    return <Section accessory={<Thumbnail url={canonicalUrl(post.thumbnail.src)} size={size} />}>{text}</Section>;
}

const MAX_OLDER_POSTS = 4;

function olderPostsFold(posts: readonly PostSummary[]): PreviewFold {
    return {
        label: 'Older posts',
        content: (
            <>
                {posts.map((post) => (
                    <PostRow key={post.slug} post={post} size="small" />
                ))}
            </>
        )
    };
}

/** Takes the listed posts, newest first. */
export function blogPreview([latest, ...rest]: readonly PostSummary[]): PreviewCardProps {
    const older = rest.slice(0, MAX_OLDER_POSTS);
    return {
        ...BLOG_CRUMB,
        title: BLOG_NAME,
        body: BLOG_DESCRIPTION,
        menu: [{ links: [SITE_LINK.home, SITE_LINK.guide, SITE_LINK.docs] }],
        ...(latest && { feature: <PostRow post={latest} size="medium" eyebrow="Latest post" /> }),
        folds: older.map((_, fewer) => [olderPostsFold(older.slice(0, older.length - fewer))])
    };
}

const bylineOf = (post: PostSummary): string => `**${joinList(post.authors.map((author) => author.name))}**`;

const MS_PER_SECOND = 1000;

// discord shows the date in each reader's timezone. noon UTC falls on the same day from UTC-12 to UTC+11
const discordDate = (date: string): string => `<t:${Date.parse(`${date}T12:00:00Z`) / MS_PER_SECOND}:D>`;

export function postPreview(post: PostSummary, twinMarkdown: string): PreviewCardProps {
    return {
        ...BLOG_CRUMB,
        title: post.title,
        body: post.description,
        subtext: [bylineOf(post), discordDate(post.created), readTimeLabel(post.minutes)],
        ...(post.cover && { bannerUrl: canonicalUrl(post.cover.src) }),
        menu: [
            {
                links: [
                    { ...BLOG_LINK, label: 'All posts' },
                    ...(post.unlisted ? [] : [markdownLink(canonicalUrl(twinPath(post.slug)))]),
                    editLink(post.editUrl)
                ]
            }
        ],
        folds: sectionFolds(twinMarkdown, canonicalUrl(post.url), { pictures: true })
    };
}
