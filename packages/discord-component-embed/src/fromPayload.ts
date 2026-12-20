import { collectInto, throwFirst } from './collector';
import { ComponentEmbedError } from './ComponentEmbedError';
import { checkJsonSize } from './limits';
import { PayloadReader } from './PayloadReader';
import { collectErrors } from './toComponentEmbed';

import type { EmbedElement } from './element';
import type { ComponentEmbedPayload } from './toComponentEmbed';

/**
 * Turns a component embed's JSON back into a tree. Use it to check JSON you wrote by hand or got from somewhere else.
 * Pass the result to {@link toComponentEmbed} or {@link toComponentEmbedJson}. They throw the same errors they
 * throw for a tree built with JSX.
 *
 * @throws A {@link ComponentEmbedError} when the JSON can't become a tree, like a component with a type no embed allows
 * or a separator spacing other than 1 or 2. Its `path` lists the JSON keys that lead to the problem.
 *
 * @example
 * ```ts
 * // parsed JSON goes straight in
 * const payload = JSON.parse(await readFile('embed.json', 'utf8'));
 * toComponentEmbed(fromPayload(payload));
 * ```
 *
 * @example
 * ```ts
 * // annotate an object you write in code to get autocomplete and type errors
 * const card: ComponentEmbedPayload = {
 *     component: { type: 17, components: [{ type: 10, content: '# Hello' }] }
 * };
 * toComponentEmbedScript(fromPayload(card));
 * ```
 */
export function fromPayload(payload: ComponentEmbedPayload): EmbedElement {
    return new PayloadReader(throwFirst).payload(payload);
}

// the first error in each broken component
export function collectPayloadErrors(payload: unknown, sentJson: string): ComponentEmbedError[] {
    const errors: ComponentEmbedError[] = [];
    const collector = collectInto(errors);
    collector.map([sentJson], checkJsonSize);
    const sizeErrors = errors.length;
    try {
        const tree = new PayloadReader(collector).payload(payload);
        if (errors.length === sizeErrors) errors.push(...collectErrors(tree));
    } catch (error) {
        if (!(error instanceof ComponentEmbedError)) throw error;
        errors.push(error);
    }
    return errors;
}
