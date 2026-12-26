import { codeBlock } from '@seedcord/ui/cards/LinkPreview';
import { range } from 'es-toolkit';

import { discordMarkdown } from './discordMarkdown';
import { foldSets, nameTexts } from './foldSets';

import type { ClassLikeModel, CommentParagraph, EntityModel, EnumModel, FunctionModel } from '#lib/docs/types';
import type { PreviewFold } from '@seedcord/ui/cards/LinkPreview';
import type { SizedFold } from './foldSets';

const codeFold = (label: string, code: string): SizedFold => ({ label, texts: [codeBlock(code)] });

function bullet(name: string, about: readonly CommentParagraph[]): string {
    const [line = ''] = discordMarkdown(about[0]?.plain ?? '').split('\n');
    return `- ${name} ${line}`.trimEnd();
}

function membersOf({ properties, methods }: ClassLikeModel): string[] {
    return [...properties.map(({ label }) => label), ...methods.map(({ label }) => `${label}()`)];
}

function enumTexts({ members }: EnumModel, pageUrl: string): string[] {
    const described = members.map(({ id, label, summary }) => bullet(`[\`${label}\`](${pageUrl}#${id})`, summary));
    return [described.join('\n'), ...nameTexts(members.map(({ label }) => label))];
}

function functionFolds({ signatures }: FunctionModel): SizedFold[] {
    const [only, ...overloads] = signatures;
    // no folds for overloads because two of them don't fit in a card
    if (!only || overloads.length > 0) return [];

    const parameters = only.parameters.map(({ name, optional, documentation }) =>
        bullet(`\`${name}${optional ? '?' : ''}\``, documentation)
    );
    return [{ label: 'Parameters', texts: [parameters.join('\n')] }, codeFold('Signature', only.code.text)];
}

function kindFolds(entity: EntityModel, pageUrl: string): SizedFold[] {
    switch (entity.kind) {
        case 'class':
        case 'interface': {
            const members = { label: 'Members', texts: nameTexts(membersOf(entity)) };
            return [codeFold('Signature', entity.signature.text), members];
        }
        case 'enum': {
            return [{ label: 'Members', texts: enumTexts(entity, pageUrl) }];
        }
        case 'function': {
            return functionFolds(entity);
        }
        default: {
            return [codeFold('Signature', entity.declaration.text)];
        }
    }
}

/** Fold sets for a symbol's card, biggest first. They shorten the names, then remove one fold from the top and start over. */
export function symbolFolds(entity: EntityModel, pageUrl: string): PreviewFold[][] {
    const folds = kindFolds(entity, pageUrl).filter(({ texts }) => texts[0] !== '');
    const [example] = entity.summaryExamples;
    if (example && folds.length > 0) folds.unshift(codeFold('Example', example.code.text));
    return range(folds.length).flatMap((removed) => foldSets(folds.slice(removed)));
}
