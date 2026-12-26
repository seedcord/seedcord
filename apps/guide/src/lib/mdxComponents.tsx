import { Card, CodeBlock, GUIDE, cn, isSitePath, tw } from '@seedcord/ui';
import { AnchoredHeading } from '@seedcord/ui/primitives/AnchoredHeading';
import { readFenceElement } from '@seedcord/ui/code/fence';
import { highlightInlineToHtml } from '@seedcord/ui/code/shiki';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import { Callout } from '#components/Callout';
import { HoverHint } from '#components/HoverHint';
import { Shell } from '#components/Shell';
import { Tab, Tabs } from '#components/Tabs';
import { LINK, Ref } from '#components/Ref';
import { TypeHover } from '#components/TypeHover';
import { FENCE_ATTR } from '#lib/rehypeFenceMeta';
import { twoslashBlock } from '#lib/twoslash';

import type { FenceMode } from '#lib/twoslash';
import type { MDXComponents } from 'mdx/types';
import type { HighlightLanguage } from '@seedcord/ui/code/shiki';
import type { ComponentProps, ReactElement, ReactNode } from 'react';

interface FenceProps {
    children?: ReactNode;
}

const FRAME_WEIGHTS = {
    thin: tw`border`,
    regular: tw`border-2`,
    thick: tw`border-4`
} as const;

// the block class below lets these auto margins move the image
const ALIGNMENTS = {
    left: tw`me-auto`,
    center: tw`mx-auto`,
    right: tw`ms-auto`
} as const;

interface ImageProps extends ComponentProps<'img'> {
    frame?: keyof typeof FRAME_WEIGHTS | false;
    align?: keyof typeof ALIGNMENTS;
}

// a typo would otherwise render as a padded box without an edge
function pick<Options extends Record<string, string>>(options: Options, key: keyof Options, prop: string): string {
    const found = options[key];
    if (found === undefined)
        throw new Error(`${String(key)} is not a ${prop}. Write one of ${Object.keys(options).join(', ')}.`);

    return found;
}

function underBasePath(src: ImageProps['src']): ImageProps['src'] {
    return typeof src === 'string' && isSitePath(src) ? GUIDE.path + src : src;
}

function GuideImage({ alt, src, frame = false, align = 'left', className, ...props }: ImageProps): ReactElement {
    return (
        // eslint-disable-next-line @next/next/no-img-element -- next/image requires width and height, both optional on ImageProps
        <img
            {...props}
            src={underBasePath(src)}
            alt={alt}
            loading="lazy"
            decoding="async"
            className={cn(
                'block h-auto max-w-full rounded-md',
                pick(ALIGNMENTS, align, 'align'),
                frame !== false &&
                    cn(pick(FRAME_WEIGHTS, frame, 'frame'), 'border-(--border) bg-(--bg-surface-subtle) p-2'),
                className
            )}
        />
    );
}

function GuideTable({ children, ...props }: ComponentProps<'table'>): ReactElement {
    return (
        <Card as="div" size="none" data-table className={cn('overflow-hidden')}>
            <div className={cn('nice-scroll overflow-x-auto')}>
                <table
                    {...props}
                    className={cn(
                        'w-full border-collapse text-left text-sm [&_td_code]:whitespace-nowrap sm:[&_td:first-child]:whitespace-nowrap sm:[&_th:first-child]:whitespace-nowrap'
                    )}
                >
                    {children}
                </table>
            </div>
        </Card>
    );
}

interface Fenced {
    code: string;
    lang: HighlightLanguage;
    title: string | undefined;
    output: boolean;
    mode: FenceMode;
}

function modeOf(props: Record<string, unknown>): FenceMode {
    if (!(FENCE_ATTR.twoslash in props)) return 'off';

    return FENCE_ATTR.hovers in props ? 'hovers' : 'check';
}

function readFence(children: ReactNode): Fenced | null {
    const fence = readFenceElement(children);
    if (!fence) return null;

    return {
        code: fence.code.replace(/\n$/, ''),
        lang: fence.language ?? 'ts',
        title: fence.title,
        output: FENCE_ATTR.output in fence.props,
        mode: modeOf(fence.props)
    };
}

export const ANCHOR_SIZE = { h1: 24, h2: 18, h3: 15, h4: 14 } as const;

// need to translate because lucide centres the hash based on the center of the text. it looks weird
export const ANCHOR_DROP = {
    h1: tw`ms-[2px] translate-y-[3px]`,
    h2: tw`-ms-px translate-y-[1.5px]`,
    h3: tw`ms-[-2.5px] translate-y-[1.5px]`,
    h4: tw`ms-[-3px] translate-y-px`
} as const;

const HEADINGS = {
    h2: { className: tw`mt-6 text-2xl/snug`, anchorSize: ANCHOR_SIZE.h2, anchorDrop: ANCHOR_DROP.h2 },
    h3: { className: tw`mt-4 text-xl/snug`, anchorSize: ANCHOR_SIZE.h3, anchorDrop: ANCHOR_DROP.h3 },
    h4: { className: tw`mt-3 text-lg/snug`, anchorSize: ANCHOR_SIZE.h4, anchorDrop: ANCHOR_DROP.h4 }
} as const;

function headingFor(tag: keyof typeof HEADINGS): (props: ComponentProps<'h2'>) => ReactElement {
    return function Heading(props: ComponentProps<'h2'>): ReactElement {
        return (
            <AnchoredHeading
                {...props}
                as={tag}
                wrapperClassName={HEADINGS[tag].className}
                className={cn('font-display font-semibold text-(--text)')}
                anchorSize={HEADINGS[tag].anchorSize}
                anchorClassName={HEADINGS[tag].anchorDrop}
            />
        );
    };
}

async function InlineCode({ children }: FenceProps): Promise<ReactElement> {
    const html = typeof children === 'string' ? await highlightInlineToHtml(children) : null;
    if (!html) return <code className={cn('shiki-inline')}>{children}</code>;

    return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

async function Fence({ children }: FenceProps): Promise<ReactElement> {
    const fence = readFence(children);
    if (!fence) return <pre>{children}</pre>;

    const representation = await twoslashBlock(fence.code, fence.lang, fence.mode);

    const hoverable = fence.mode === 'hovers';
    const block = (
        <CodeBlock
            representation={representation}
            label={fence.title}
            copyValue={fence.output ? null : undefined}
            actions={hoverable ? <HoverHint /> : undefined}
        />
    );

    return hoverable ? <TypeHover>{block}</TypeHover> : block;
}

const OFF_SITE = /^[a-z]+:/i;

type MarkdownLinkProps = Pick<ComponentProps<'a'>, 'href' | 'title' | 'children'>;

function GuideLink({ href, children, ...props }: MarkdownLinkProps): ReactElement {
    // next's Link skips the scroll when the url already ends in the same #hash, and the browser doesn't
    if (href === undefined || href.startsWith('#')) {
        return (
            <a {...props} href={href} className={cn(LINK)}>
                {children}
            </a>
        );
    }

    if (!OFF_SITE.test(href)) {
        return (
            <Link {...props} href={href} className={cn(LINK)}>
                {children}
            </Link>
        );
    }

    return (
        <a {...props} href={href} target="_blank" rel="noreferrer noopener" className={cn(LINK)}>
            {children} <ArrowUpRight aria-hidden className={cn('inline size-[0.8em] align-[-0.05em]')} />
            <span className={cn('sr-only')}>(opens in a new tab)</span>
        </a>
    );
}

export const mdxComponents = {
    pre: Fence,
    h2: headingFor('h2'),
    h3: headingFor('h3'),
    h4: headingFor('h4'),
    p: (props) => <p {...props} className={cn('text-base/relaxed text-(--text)')} />,
    a: GuideLink,
    strong: (props) => <strong {...props} className={cn('font-semibold')} />,
    ul: (props) => <ul {...props} className={cn('list-disc space-y-1 ps-6 text-base/relaxed text-(--text)')} />,
    ol: (props) => <ol {...props} className={cn('list-decimal space-y-1 ps-6 text-base/relaxed text-(--text)')} />,
    code: InlineCode,
    blockquote: (props) => (
        <blockquote
            {...props}
            // the p mapping above sets its own color
            className={cn('flex flex-col gap-3 border-s-2 border-(--border) ps-4 [&>p]:text-(--text-muted)')}
        />
    ),
    hr: (props) => <hr {...props} className={cn('my-3 border-(--border)')} />,
    table: GuideTable,
    thead: (props) => <thead {...props} className={cn('border-b border-(--border) bg-(--surface-moderate)')} />,
    tbody: (props) => <tbody {...props} className={cn('divide-y divide-(--border)/70')} />,
    th: (props) => <th {...props} className={cn('px-3 py-2 align-top font-semibold text-(--text)')} />,
    td: (props) => <td {...props} className={cn('px-3 py-2 align-top text-(--text)')} />,
    img: GuideImage,
    // a lowercase tag written as jsx in an mdx file skips this map
    Image: GuideImage,
    Callout,
    Shell,
    Ref,
    Tabs,
    Tab
} satisfies MDXComponents;
