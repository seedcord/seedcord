import { PreviewCard } from '@seedcord/ui/cards/LinkPreview';
import { toComponentEmbedJson } from 'discord-component-embed';
import { describe, expect, it } from 'vite-plus/test';

import { guidePreview } from '#lib/linkPreview';

import type { PreviewCardProps } from '@seedcord/ui/cards/LinkPreview';

const ORDER = [
    { label: 'Start here', href: '/', tab: 'Start' },
    { label: 'Gateway or http', href: '/gateway-or-http', tab: 'Start' },
    { label: 'Create your Discord application', href: '/discord-application', tab: 'Start' },
    { label: 'Your first bot', href: '/first-bot', tab: 'Start' },
    { label: 'The core object', href: '/core', tab: 'Start' },
    { label: 'Replying', href: '/replying', tab: 'Replying' },
    { label: 'Deferring', href: '/replying/deferring', tab: 'Replying', group: 'Sending' },
    { label: 'Custom IDs', href: '/components/custom-ids', tab: 'Components', group: 'Custom IDs' }
];

function preview(url: string, title: string, twinMarkdown = ''): PreviewCardProps {
    const path = `${url.slice(1) || 'index'}.mdx`;
    return guidePreview({ page: { url, path, data: { title, description: 'A page.' } }, order: ORDER, twinMarkdown });
}

const menuLabels = ({ menu }: PreviewCardProps): string[] =>
    menu.flatMap(({ links }) => links.map(({ label }) => label));

describe('guidePreview', () => {
    it('shows the tab and group, and the page position in its tab', () => {
        const card = preview('/replying/deferring', 'Deferring');

        expect(card.breadcrumb).toEqual(['guide', 'Replying', 'Sending']);
        expect(card.subtext?.[0]).toBe('2 of 2 in Replying');
    });

    it("doesn't include a group that repeats the page title", () => {
        expect(preview('/components/custom-ids', 'Custom IDs').breadcrumb).toEqual(['guide', 'Components']);
    });

    it('titles the front page with the site name', () => {
        expect(preview('/', 'Start here').title).toBe('seedcord guide');
    });

    it('links the next page first, and the other sites from the front page', () => {
        expect(menuLabels(preview('/', 'Start here'))).toEqual(['Home', 'Docs', 'GitHub', 'Markdown']);
        expect(menuLabels(preview('/replying', 'Replying'))).toEqual(['Deferring', 'Markdown', 'Edit on GitHub']);
        expect(menuLabels(preview('/components/custom-ids', 'Custom IDs'))).toEqual(['Markdown', 'Edit on GitHub']);
    });

    it('makes a fold for each section, linked to the full url of the page', () => {
        const card = preview('/replying', 'Replying', '## Ephemeral replies\n\nOnly the caller sees them.');
        const json = toComponentEmbedJson(<PreviewCard {...card} />);

        expect(card.folds?.[0]?.map(({ label }) => label)).toEqual(['Ephemeral replies']);
        expect(json).toContain('(https://seedcord.org/guide/replying/#ephemeral-replies)');
    });

    it('links the first bot pages and every other tab from the front page', () => {
        const json = toComponentEmbedJson(<PreviewCard {...preview('/', 'Start here')} />);

        expect(json).toContain('3. [Your first bot](https://seedcord.org/guide/first-bot/)');
        expect(json).toContain(
            '"- [Replying](https://seedcord.org/guide/replying/)\\n- [Components](https://seedcord.org/guide/components/custom-ids/)"'
        );
    });

    it('rounds a short page up to one minute', () => {
        expect(preview('/replying', 'Replying', 'Hi.').subtext?.at(-1)).toBe('1 min read');
    });
});
