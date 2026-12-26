import { defaultHandlers } from 'mdast-util-to-markdown';

import { absoluteUrl } from '#src/site/sites';

import type { LLMsOptions } from 'fumadocs-core/mdx-plugins/remark-llms';
import type { Image, Link } from 'mdast';

interface TwinDocument {
    title: string;
    description?: string | undefined;
    byline?: string | undefined;
    body: string;
}

export function twinDocument({ title, description, byline, body }: TwinDocument): string {
    const head = [`# ${title}`, description, byline].filter((part) => part !== undefined).join('\n\n');
    return `${head}\n\n${body.replace(/^\n+/, '')}`;
}

export function twinOptions(canonicalUrl: (path: string) => string): LLMsOptions {
    const withFullUrl = <Target extends Link | Image>(node: Target): Target => ({
        ...node,
        url: absoluteUrl(node.url, canonicalUrl)
    });

    return {
        headingIds: false,
        // otherwise the copy would show {/* prettier-ignore-start */} as text
        filterElement: (node) => node.type !== 'mdxFlowExpression',
        handlers: {
            link: (node: Link, ...rest) => defaultHandlers.link(withFullUrl(node), ...rest),
            image: (node: Image, ...rest) => defaultHandlers.image(withFullUrl(node), ...rest)
        }
    };
}
