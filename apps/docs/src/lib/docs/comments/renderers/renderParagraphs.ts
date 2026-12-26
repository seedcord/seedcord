import { marked } from 'marked';

import { markdownFence } from '#lib/docs/comments/fence';
import { resolveInlineHref } from '#lib/docs/comments/resolvers';
import { highlightCodeToken } from '#lib/docs/highlightCodeToken';
import { sanitizeHtml } from '#lib/sanitizeHtml';
import { highlightInlineToHtml } from '@seedcord/ui/code/shiki';

import { decorateProseLinks } from './decorateProseLinks';

import type { FormatContext, CommentParagraph, CommentDisplayPart } from '#lib/docs/types';
import type { DocComment } from '@seedcord/docs-engine';
import type { Tokens } from 'marked';

marked.use({
    async: true,
    walkTokens: async (token) => {
        await highlightCodeToken(token);
        if (token.type !== 'codespan') return;
        const { text } = token as Tokens.Codespan;
        const html = await highlightInlineToHtml(text);
        if (!html) return;
        Object.assign(token, { type: 'html', text: html });
    }
});

export function partsToMarkdown(parts: readonly CommentDisplayPart[], context: FormatContext): string {
    let markdown = '';

    for (const part of parts) {
        switch (part.kind) {
            case 'text': {
                markdown += part.text;
                break;
            }
            case 'code': {
                markdown += `\`${part.text}\``;
                break;
            }
            case 'fence': {
                markdown += markdownFence(part.language, part.text);
                break;
            }
            case 'inline-tag': {
                if (part.tag === '@link' || part.tag === '@linkcode' || part.tag === '@linkplain') {
                    const href = resolveInlineHref(part, context);
                    const label = (part.text || href) ?? '';
                    if (href) {
                        markdown += `[\`${label}\`](${href})`;
                    } else {
                        markdown += label;
                    }
                } else {
                    markdown += part.text || '';
                }
                break;
            }
            default: {
                break;
            }
        }
    }

    return markdown;
}

export async function renderParagraphs(comment: DocComment, context: FormatContext): Promise<CommentParagraph[]> {
    const parts = collectSummaryParts(comment);
    if (parts.length === 0) {
        return [];
    }

    const markdown = partsToMarkdown(parts, context);
    const parsed = await marked.parse(markdown, { async: true });
    const html = sanitizeHtml(decorateProseLinks(parsed, context.manifestPackage));

    return [
        {
            plain: markdown,
            html: html
        }
    ];
}

function collectSummaryParts(comment: DocComment): CommentDisplayPart[] {
    const parts: CommentDisplayPart[] = [];

    if (comment.summaryParts.length > 0) {
        parts.push(...comment.summaryParts);
    } else if (comment.summary.length > 0) {
        parts.push({ kind: 'text', text: comment.summary });
    }

    const remarksTag = comment.blockTags.find((t) => t.tag === '@remarks');
    if (remarksTag) {
        if (parts.length > 0) {
            parts.push({ kind: 'text', text: '\n\n' });
        }
        parts.push(...remarksTag.content);
    }

    return parts;
}
