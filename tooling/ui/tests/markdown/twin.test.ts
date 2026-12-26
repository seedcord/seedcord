import { describe, expect, it } from 'vite-plus/test';

import { twinDocument } from '#src/markdown/twin';

describe('twinDocument', () => {
    it('puts the title, description and byline above the body', () => {
        const doc = twinDocument({
            title: 'Options',
            description: 'Reading input.',
            byline: 'By Dhruv.',
            body: 'Prose.\n'
        });

        expect(doc).toBe('# Options\n\nReading input.\n\nBy Dhruv.\n\nProse.\n');
    });

    it('starts with the body when a page has an undefined description', () => {
        expect(twinDocument({ title: 'Options', body: 'Prose.\n' })).toBe('# Options\n\nProse.\n');
    });

    // the stringified body opens on a blank line
    it('puts one blank line above the body', () => {
        expect(twinDocument({ title: 'Options', body: '\n\nProse.\n' })).toBe('# Options\n\nProse.\n');
    });
});
