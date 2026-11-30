import { describe, expect, it } from 'vite-plus/test';

import { PreviewSite } from '#src/preview/PreviewSite';

describe('PreviewSite', () => {
    it('gives each app its own worker, with the guide routed under /guide', () => {
        expect(new PreviewSite(7).targets()).toEqual({
            home: { worker: 'seedcord-home-pr7', route: 'pr7.seedcord.org/*', url: 'https://pr7.seedcord.org/' },
            guide: {
                worker: 'seedcord-guide-pr7',
                route: 'pr7.seedcord.org/guide*',
                url: 'https://pr7.seedcord.org/guide/'
            }
        });
    });
});
