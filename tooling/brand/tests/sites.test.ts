import { describe, expect, it } from 'vite-plus/test';

import { releaseSites, SiteAddress } from '#src/sites';

describe('releaseSites', () => {
    it('sends a prerelease to next.seedcord.org and a release to seedcord.org', () => {
        const next = releaseSites('0.25.0-next.2');
        const stable = releaseSites('0.25.0');

        expect([next.guide.url, next.telemetry]).toEqual([
            'https://next.seedcord.org/guide',
            'https://next.seedcord.org/telemetry'
        ]);
        expect([stable.guide.url, stable.telemetry]).toEqual([
            'https://seedcord.org/guide',
            'https://seedcord.org/telemetry'
        ]);
    });
});

describe('SiteAddress pages', () => {
    const guide = new SiteAddress('https://seedcord.org/guide', { trailingSlash: true });
    const docs = new SiteAddress('https://seedcord.org/docs', { trailingSlash: false });

    it('gives the front page in the form that each site serves it', () => {
        expect([guide.home, docs.home]).toEqual(['https://seedcord.org/guide/', 'https://seedcord.org/docs']);
    });

    it('adds the slash on a site that ends its pages in one', () => {
        expect(guide.page('/tooling')).toBe('https://seedcord.org/guide/tooling/');
        expect(guide.page('/tooling/')).toBe('https://seedcord.org/guide/tooling/');
    });

    it('removes the slash on a site that ends its pages without one', () => {
        expect(docs.page('/packages/core/latest/')).toBe('https://seedcord.org/docs/packages/core/latest');
    });

    it('keeps a query or a hash after the slash', () => {
        expect(guide.pagePath('/checks/gates#combining')).toBe('/checks/gates/#combining');
        expect(guide.pagePath('/tooling?tab=cli')).toBe('/tooling/?tab=cli');
    });

    // sitemap.xml returns a 404 with a trailing slash
    it("keeps a file's path as written", () => {
        expect(guide.page('/sitemap.xml')).toBe('https://seedcord.org/guide/sitemap.xml');
        expect(docs.page('/packages/core.md')).toBe('https://seedcord.org/docs/packages/core.md');
    });

    it('keeps a link to another host as written', () => {
        expect(guide.pagePath('https://discord.com/developers')).toBe('https://discord.com/developers');
        expect(guide.pagePath('//cdn.seedcord.org/index.json')).toBe('//cdn.seedcord.org/index.json');
    });

    it('keeps its base path and slash rule on another origin', () => {
        expect(guide.withOrigin('https://next.seedcord.org').home).toBe('https://next.seedcord.org/guide/');
    });
});

describe('SiteAddress', () => {
    const guide = new SiteAddress('https://seedcord.org/guide', { trailingSlash: true });

    it('keeps the base path when it joins a path', () => {
        expect(guide.at('/tooling/')).toBe('https://seedcord.org/guide/tooling/');
    });

    it('answers the site root with one trailing slash', () => {
        expect(guide.at('/')).toBe('https://seedcord.org/guide/');
    });

    it('answers an empty path with the base url itself', () => {
        expect(guide.at('')).toBe('https://seedcord.org/guide');
    });

    it('joins a path written without a leading slash', () => {
        expect(guide.at('sitemap.xml')).toBe('https://seedcord.org/guide/sitemap.xml');
    });

    it('joins onto a site without a base path', () => {
        const home = new SiteAddress('https://seedcord.org', { trailingSlash: true });

        expect(home.at('/sitemap.xml')).toBe('https://seedcord.org/sitemap.xml');
    });

    it('reads a base url given with a trailing slash the same as one without', () => {
        const slashed = new SiteAddress('https://preview.example.dev/docs/', { trailingSlash: false });

        expect(slashed.url).toBe('https://preview.example.dev/docs');
        expect(slashed.at('/packages')).toBe('https://preview.example.dev/docs/packages');
    });

    it("doesn't include the protocol in its label", () => {
        expect(guide.label).toBe('seedcord.org/guide');
        expect(new SiteAddress('http://localhost:3001/docs', { trailingSlash: false }).label).toBe(
            'localhost:3001/docs'
        );
    });

    it('gives its base path and export folder, both without a base at the origin root', () => {
        const home = new SiteAddress('https://seedcord.org', { trailingSlash: true });

        expect([guide.path, guide.exportDir]).toEqual(['/guide', 'dist/guide']);
        expect([home.path, home.exportDir]).toEqual(['', 'dist']);
    });
});
