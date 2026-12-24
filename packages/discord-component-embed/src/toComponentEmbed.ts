import { messageOf } from './checks';
import { collectInto, throwFirst } from './collector';
import { ComponentEmbedError } from './ComponentEmbedError';
import { Container } from './components';
import { checkComponentLimits, checkJsonSize } from './limits';
import { scriptSafeJson } from './scriptSafeJson';
import { nameOf, place } from './tree';
import { TreeReader } from './TreeReader';

import type { Collector } from './collector';
import type { ContainerProps } from './components';
import type { EmbedElement } from './element';
import type { APIContainerComponent } from 'discord-api-types/v10';

/** The JSON document Discord reads from a page to build a component embed. */
export interface ComponentEmbedPayload {
    component: APIContainerComponent;
}

/**
 * Converts a {@link Container} tree into the JSON document Discord reads for a component embed. To write the JSON
 * into a page, use {@link toComponentEmbedJson} or {@link toComponentEmbedScript}. Both escape it for a `<script>` tag.
 *
 * @throws A {@link ComponentEmbedError} when the tree breaks a rule of the format.
 * @throws A {@link ComponentEmbedError} when your own code throws while the package reads it. Check `error.code` to tell the two apart.
 *
 * @example
 * ```tsx
 * const payload = toComponentEmbed(
 *     <Container accentColor={0xf8f6e8}>
 *         <TextDisplay># seedcord</TextDisplay>
 *     </Container>
 * );
 * // payload.component.accent_color is 16316136
 * // payload.component.components is [{ type: 10, content: '# seedcord' }]
 * ```
 *
 * @example
 * ```tsx
 * // catch a broken preview in CI
 * for (const page of await getAllGuidePages()) {
 *     expect(() => toComponentEmbed(<GuidePreview page={page} />)).not.toThrow();
 * }
 * ```
 */
export function toComponentEmbed(root: EmbedElement): ComponentEmbedPayload {
    return buildEmbed(root, scriptSafeJson).payload;
}

type ToJson = (payload: ComponentEmbedPayload) => string;

// the size check measures the json that toJson returns
export function buildEmbed(root: EmbedElement, toJson: ToJson): { payload: ComponentEmbedPayload; json: string } {
    try {
        const payload = buildPayload(root, throwFirst);
        const json = toJson(payload);
        checkComponentLimits(payload.component, throwFirst);
        checkJsonSize(json);
        return { payload, json };
    } catch (error) {
        throw asEmbedError(error);
    }
}

export function collectErrors(root: EmbedElement): ComponentEmbedError[] {
    const errors: ComponentEmbedError[] = [];
    const collector = collectInto(errors);
    try {
        const payload = buildPayload(root, collector);
        // the counts would miss a component that failed to build
        if (errors.length === 0) checkComponentLimits(payload.component, collector);
    } catch (error) {
        errors.push(asEmbedError(error));
    }
    return errors;
}

function asEmbedError(error: unknown): ComponentEmbedError {
    if (error instanceof ComponentEmbedError) return error;
    return new ComponentEmbedError('ReadFailed', `Reading the component tree threw: ${messageOf(error)}.`, {
        cause: error
    });
}

function buildPayload(root: EmbedElement, collector: Collector): ComponentEmbedPayload {
    const [container, ...rest] = place(root, []);
    if (rest.length > 0) {
        throw new ComponentEmbedError(
            'InvalidStructure',
            `The root has ${String(rest.length + 1)} elements. Put all of the components in one <Container> and pass only that.`
        );
    }
    if (container?.element.type !== Container) {
        const found = container ? `<${nameOf(container.element.type)}>` : 'nothing';
        throw new ComponentEmbedError('InvalidStructure', `The root has to be a <Container>, got ${found}.`, {
            path: container?.path ?? []
        });
    }

    return {
        component: new TreeReader(collector).container(container.element.props as ContainerProps, container.path)
    };
}
