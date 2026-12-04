import { DEFAULT_INLINE_LANG, FENCE_PREFIX_LENGTH, FENCE_SUFFIX } from '#lib/docs/comments/constants';
import { highlightCode } from '#lib/docs/formatting';

import type { CommentExample } from '#lib/docs/types';
import type { DocComment, DocCommentExample } from '@seedcord/docs-engine';

export async function renderExamples(comment: DocComment): Promise<CommentExample[]> {
    const sourceExamples: DocCommentExample[] | undefined =
        Array.isArray(comment.examples) && comment.examples.length > 0
            ? comment.examples
            : collectExamplesFromBlockTags(comment);

    if (!Array.isArray(sourceExamples) || sourceExamples.length === 0) return [];

    const pending: Promise<CommentExample>[] = [];
    for (const example of sourceExamples) {
        const { code, language } = extractExample(example);
        if (!code) continue;

        pending.push(
            highlightCode(code, language).then((representation) => {
                const entry: CommentExample = { code: representation };
                if (example.caption) entry.caption = example.caption;
                return entry;
            })
        );
    }

    return Promise.all(pending);
}

function extractExample(example: DocCommentExample): { code: string; language: string } {
    const raw = example.content.trim();
    if (!raw.startsWith('```')) {
        return {
            code: raw,
            language: (example.language ?? DEFAULT_INLINE_LANG).toLowerCase()
        };
    }

    const fenceEnd = raw.lastIndexOf(FENCE_SUFFIX);
    if (fenceEnd === -1) {
        return {
            code: raw,
            language: (example.language ?? DEFAULT_INLINE_LANG).toLowerCase()
        };
    }

    const firstNewline = raw.indexOf('\n');
    if (firstNewline === -1) {
        return {
            code: raw,
            language: (example.language ?? DEFAULT_INLINE_LANG).toLowerCase()
        };
    }

    const prefixLanguage = raw.slice(FENCE_PREFIX_LENGTH, firstNewline).trim();
    const fallbackLanguage = example.language ?? DEFAULT_INLINE_LANG;
    const languageValue = prefixLanguage.length > 0 ? prefixLanguage : fallbackLanguage;
    const body = raw.slice(firstNewline + 1, fenceEnd).trim();

    return {
        code: body,
        language: languageValue.toLowerCase()
    };
}

function collectExamplesFromBlockTags(comment: DocComment): DocCommentExample[] | undefined {
    if (comment.blockTags.length === 0) return undefined;

    const collected: DocCommentExample[] = [];
    for (const tag of comment.blockTags) {
        if (tag.tag !== '@example') continue;

        const text = tag.text.length > 0 ? tag.text : undefined;

        let contentText: string | undefined;
        if (tag.content.length > 0) {
            contentText = tag.content.map((c) => c.text).join('');
        }

        const value = text ?? contentText;
        if (value?.length) {
            collected.push({ content: value });
        }
    }

    return collected.length > 0 ? collected : undefined;
}
