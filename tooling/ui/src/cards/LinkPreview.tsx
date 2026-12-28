import { BRAND_COLORS, PRODUCTION_SITES } from '@seedcord/brand';
import {
    Collapsible,
    CollapsibleItem,
    ComponentEmbedError,
    Container,
    LinkButton,
    LinkMenuItem,
    MediaGallery,
    MediaGalleryItem,
    OverflowMenu,
    OverflowMenuGroup,
    Section,
    Separator,
    TextDisplay,
    toComponentEmbedJson
} from 'discord-component-embed';

import { GUIDE_URL, HOME_URL, REPO_URL } from '#src/site/sites';

import type { ReactElement } from 'react';
import type { Except } from 'type-fest';

export const PREVIEW_EMOJI = {
    seedcord: '<:seedcord:1538077321318236281>',
    home: '<:sc_home:1555953281119948880>',
    guide: '<:sc_guide:1555953282554400878>',
    docs: '<:sc_docs:1555953283443589143>',
    blog: '<:sc_blog:1586113583429853307>',
    github: '<:sc_github:1555953244336029828>',
    markdown: '<:sc_markdown:1555953243568480256>',
    npm: '<:sc_npm:1555953242540736532>',
    discord: '<:sc_discord:1586113577918529576>',
    youtube: '<:sc_youtube:1587247282313633993>',
    dce: '<:sc_dce:1586113585296445520>',
    edit: '<:sc_edit:1586113579357176040>',
    next: '<:sc_next:1586113581194416219>',
    version: '<:sc_version:1586113582553104599>',
    class: '<:sc_class:1555953251088867361>',
    interface: '<:sc_interface:1555953250321170503>',
    type: '<:sc_type:1555953249054629929>',
    function: '<:sc_function:1555953247708254280>',
    enum: '<:sc_enum:1555953246697299968>',
    variable: '<:sc_variable:1555953245313044523>',
    caret: '<:sc_caret_lg:1555958640525975572>',
    dot: '<:sc_dot:1555958638395396148>'
} as const;

export const accentColor = (hex: string): number => Number.parseInt(hex.slice(1), 16);

export const SITE_ACCENT = {
    home: accentColor(BRAND_COLORS.pith),
    guide: accentColor(BRAND_COLORS.rind),
    docs: accentColor(BRAND_COLORS.flesh)
} as const;

export interface PreviewLink {
    emoji: string;
    label: string;
    url: string;
    description?: string;
}

export const SITE_LINK = {
    home: { emoji: PREVIEW_EMOJI.home, label: 'Home', url: HOME_URL },
    guide: { emoji: PREVIEW_EMOJI.guide, label: 'Guide', url: GUIDE_URL },
    docs: { emoji: PREVIEW_EMOJI.docs, label: 'Docs', url: PRODUCTION_SITES.docs.url },
    github: { emoji: PREVIEW_EMOJI.github, label: 'GitHub', url: REPO_URL }
} as const satisfies Record<string, PreviewLink>;

export const markdownLink = (url: string): PreviewLink => ({ emoji: PREVIEW_EMOJI.markdown, label: 'Markdown', url });
export const editLink = (url: string): PreviewLink => ({ emoji: PREVIEW_EMOJI.edit, label: 'Edit on GitHub', url });

export interface PreviewMenuGroup {
    label?: string;
    links: readonly PreviewLink[];
}

export interface PreviewFold {
    label: string;
    description?: string;
    content: ReactElement;
}

export interface OldVersion {
    label: string;
    latest: { label: string; url: string };
}

export interface PreviewCardProps {
    accent: number;
    breadcrumb?: readonly string[];
    breadcrumbEmoji?: string;
    title: string;
    titleEmoji?: string;
    body: string;
    menu: readonly PreviewMenuGroup[];
    /** The last link in the menu. */
    credit?: PreviewLink;
    extraText?: string;
    subtext?: readonly string[];
    bannerUrl?: string;
    /** Shown between the text and the folds. */
    feature?: ReactElement;
    /** The same folds at different sizes, biggest first. The card shows the first one that fits. */
    folds?: readonly (readonly PreviewFold[])[];
    oldVersion?: OldVersion;
}

const EMBED_PACKAGE = 'discord-component-embed';

const EMBED_CREDIT: PreviewLink = {
    emoji: PREVIEW_EMOJI.dce,
    label: 'Make a card like this yourself',
    url: PRODUCTION_SITES.docs.at(`/packages/${EMBED_PACKAGE}/latest`),
    description: EMBED_PACKAGE
};

export const codeBlock = (code: string, lang = 'ts'): string => `\`\`\`${lang}\n${code}\n\`\`\``;

export const textFold = (label: string, text: string): PreviewFold => ({
    label,
    content: <TextDisplay>{text}</TextDisplay>
});

const withEmoji = (emoji: string | undefined, text: string): string => (emoji ? `${emoji} ${text}` : text);

// text takes <:name:id>, but a button or a menu item takes the two parts
function linkEmoji(markdown: string): { name: string; id: string } {
    const [name = '', id = ''] = markdown.slice('<:'.length, -'>'.length).split(':');
    return { name, id };
}

export function PreviewButton({ emoji, label, url }: PreviewLink): ReactElement {
    return <LinkButton url={url} label={label} emoji={linkEmoji(emoji)} />;
}

const ELLIPSIS = '…';

function shorterBodies(body: string): string[] {
    const lines = body.split('\n');
    const cuts: string[] = [];
    let inCodeBlock = false;
    lines.slice(0, -1).forEach((line, at) => {
        if (line.startsWith('```')) inCodeBlock = !inCodeBlock;
        const kept = lines.slice(0, at + 1).join('\n');
        if (!inCodeBlock) cuts.push(`${kept.trimEnd()}\n${ELLIPSIS}`);
    });
    return cuts.reverse();
}

function fitsDiscord(card: ReactElement): boolean {
    try {
        toComponentEmbedJson(card);
        return true;
    } catch (error) {
        if (error instanceof ComponentEmbedError && error.code === 'OverLimit') return false;
        throw error;
    }
}

export function PreviewCard({ folds = [], ...props }: PreviewCardProps): ReactElement {
    const sizes: { body: string; folds?: readonly PreviewFold[] }[] = [
        ...folds.map((fitted) => ({ body: props.body, folds: fitted })),
        ...[props.body, ...shorterBodies(props.body)].map((body) => ({ body }))
    ];
    for (const size of sizes) {
        const card = sizedCard(props, size.body, size.folds);
        if (fitsDiscord(card)) return card;
    }
    return sizedCard(props, ELLIPSIS);
}

function linkMenu(groups: readonly PreviewMenuGroup[]): ReactElement {
    return (
        <OverflowMenu>
            {groups.map(({ label, links }) =>
                links.length === 0 ? null : (
                    <OverflowMenuGroup key={links[0]?.url} {...(label !== undefined && { label })}>
                        {links.map(({ emoji, ...link }) => (
                            <LinkMenuItem key={link.url} {...link} emoji={linkEmoji(emoji)} />
                        ))}
                    </OverflowMenuGroup>
                )
            )}
        </OverflowMenu>
    );
}

function sizedCard(
    props: Except<PreviewCardProps, 'folds'>,
    body: string,
    folds: readonly PreviewFold[] = []
): ReactElement {
    const { accent, breadcrumb, breadcrumbEmoji, title, titleEmoji, menu, credit = EMBED_CREDIT } = props;
    const { extraText, subtext, bannerUrl, feature, oldVersion } = props;

    return (
        <Container accentColor={accent}>
            {breadcrumb ? (
                <TextDisplay>{`-# ${withEmoji(breadcrumbEmoji, breadcrumb.join(PREVIEW_EMOJI.caret))}`}</TextDisplay>
            ) : null}
            <Section accessory={linkMenu([...menu, { links: [credit] }])}>
                <TextDisplay>{`## ${withEmoji(titleEmoji, title)}\n${body}`}</TextDisplay>
            </Section>
            {extraText ? <TextDisplay>{extraText}</TextDisplay> : null}
            {subtext ? <TextDisplay>{`-# ${subtext.join(PREVIEW_EMOJI.dot)}`}</TextDisplay> : null}
            {bannerUrl ? (
                <MediaGallery>
                    <MediaGalleryItem url={bannerUrl} />
                </MediaGallery>
            ) : null}
            {feature}
            {feature && folds.length > 0 ? <Separator /> : null}
            {folds.length > 0 ? (
                <Collapsible>
                    {folds.map(({ content, ...item }) => (
                        <CollapsibleItem key={item.label} {...item}>
                            {content}
                        </CollapsibleItem>
                    ))}
                </Collapsible>
            ) : null}
            {oldVersion ? (
                <>
                    <Separator />
                    <Section
                        accessory={
                            <PreviewButton emoji={PREVIEW_EMOJI.version} label="Latest" url={oldVersion.latest.url} />
                        }
                    >
                        <TextDisplay>
                            {`**This is ${oldVersion.label}**\nThe latest is ${oldVersion.latest.label}.`}
                        </TextDisplay>
                    </Section>
                </>
            ) : null}
        </Container>
    );
}
