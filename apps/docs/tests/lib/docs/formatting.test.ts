// @vitest-environment node
import { AnchorStrategy, ReferenceResolver } from '@seedcord/docs-engine';
import { describe, expect, it } from 'vite-plus/test';

import { formatSignature } from '#lib/docs/formatting';

import type { FormatContext } from '#lib/docs/types';
import type { NodeLookup, PackageRegistry, RenderedSignature } from '@seedcord/docs-engine';

// An empty lookup makes resolve() fall through to the external-URL table. Name-only refs
// (string, Promise) then link to MDN, matching the engine's behavior without a loaded package.
const emptyLookup: NodeLookup = {
    getNodeByKey: () => null,
    getNodeBySlug: () => null,
    getNodeByGlobalSlug: () => null,
    getNodeByQualifiedName: () => null,
    getPackage: () => null
};
const emptyRegistry: PackageRegistry = {
    isKnownPackage: () => false,
    candidatePackages: (current) => [current],
    crossPackageEntity: () => null
};
const resolver = new ReferenceResolver(emptyLookup, emptyRegistry, new AnchorStrategy(emptyLookup));

// justified: the formatting path only calls engine.resolver(); stub returns the empty-lookup resolver.
const context = (): FormatContext =>
    ({ engine: { resolver: () => resolver }, manifestPackage: 'mock' }) as unknown as FormatContext;

const EMPTY_ANCHOR = /<a\b[^>]*><\/a>/;

const ref = (text: string): { kind: 'ref'; text: string; ref: { name: string } } => ({
    kind: 'ref',
    text,
    ref: { name: text }
});

describe('formatSignature link weaving', () => {
    it('keeps type links when a modifier prefix is applied (regression: the prefix removed links)', async () => {
        const render: RenderedSignature = {
            name: [{ kind: 'text', text: 'fetchThing' }],
            parameters: [{ name: 'id', optional: false, type: { parts: [ref('string')] } }],
            returnType: { parts: [ref('Promise')] }
        };

        const out = await formatSignature(render, context(), false, 'public async');

        expect(out.text.startsWith('public async ')).toBe(true);
        // shiki nests the identifier in a <span> inside the link
        expect(out.html).toContain('Reference/Global_Objects/String');
        expect(out.html).toContain('Reference/Global_Objects/Promise');
        expect(EMPTY_ANCHOR.test(out.html ?? '')).toBe(false);
    });

    it('weaves links without a prefix too', async () => {
        const render: RenderedSignature = {
            name: [{ kind: 'text', text: 'f' }],
            parameters: [{ name: 'id', optional: false, type: { parts: [ref('string')] } }]
        };

        const out = await formatSignature(render, context(), false);

        expect(out.html).toContain('Reference/Global_Objects/String');
        expect(EMPTY_ANCHOR.test(out.html ?? '')).toBe(false);
    });

    it('opens external type links in a new tab via the CodeLink.external flag', async () => {
        // refsToLinks marks `string` external and applyLinkMarkers adds target="_blank" because it
        // resolves to an MDN URL (external https).
        const render: RenderedSignature = {
            name: [{ kind: 'text', text: 'f' }],
            parameters: [{ name: 'id', optional: false, type: { parts: [ref('string')] } }]
        };

        const out = await formatSignature(render, context(), false);

        expect(out.html).toContain('target="_blank"');
    });

    it('removes the empty seam anchors DOMPurify leaves on a span-crossing link', async () => {
        // `id: string` places the link right after `: `, which shiki tokenizes across a span seam;
        // before the fix DOMPurify split that into an empty <a></a> plus the real anchor.
        const render: RenderedSignature = {
            name: [{ kind: 'text', text: 'compute' }],
            parameters: [
                { name: 'first', optional: false, type: { parts: [ref('string')] } },
                { name: 'second', optional: false, type: { parts: [ref('Promise')] } }
            ],
            returnType: { parts: [ref('boolean')] }
        };

        const out = await formatSignature(render, context(), false, 'public');

        expect(EMPTY_ANCHOR.test(out.html ?? '')).toBe(false);
        expect(out.html).toContain('Reference/Global_Objects/String');
        expect(out.html).toContain('Reference/Global_Objects/Boolean');
    });
});
