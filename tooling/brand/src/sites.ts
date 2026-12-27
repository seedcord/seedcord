interface SiteAddressOptions {
    // staticExport hands this to next.config as its trailingSlash
    trailingSlash: boolean;
}

export class SiteAddress {
    readonly url: string;
    readonly trailingSlash: boolean;

    constructor(url: string, { trailingSlash }: SiteAddressOptions) {
        this.url = url.replace(/\/+$/, '');
        this.trailingSlash = trailingSlash;
    }

    get home(): string {
        return this.page('/');
    }

    withOrigin(origin: string): SiteAddress {
        return new SiteAddress(`${origin}${this.path}`, { trailingSlash: this.trailingSlash });
    }

    pagePath(url: string): string {
        if (!url.startsWith('/') || url.startsWith('//')) return url;

        const suffixAt = url.search(/[?#]/);
        const path = suffixAt === -1 ? url : url.slice(0, suffixAt);
        const isFile = path.slice(path.lastIndexOf('/')).includes('.');
        if (isFile) return url;

        const bare = path.replace(/\/+$/, '');
        return `${this.trailingSlash ? `${bare}/` : bare}${url.slice(path.length)}`;
    }

    page(path: string): string {
        return this.at(this.pagePath(path));
    }

    get label(): string {
        return this.url.replace(/^[a-z]+:\/\//, '');
    }

    get path(): string {
        return new URL(this.url).pathname.replace(/\/$/, '');
    }

    get exportDir(): string {
        return `dist${this.path}`;
    }

    at(path: string): string {
        if (path === '') return this.url;
        return `${this.url}/${path.replace(/^\/+/, '')}`;
    }
}

export const PRODUCTION_ORIGIN = 'https://seedcord.org';
const NEXT_ORIGIN = 'https://next.seedcord.org';
export const DISCORD_URL = `${PRODUCTION_ORIGIN}/chat/`;

export const PRODUCTION_SITES = {
    home: new SiteAddress(PRODUCTION_ORIGIN, { trailingSlash: true }),
    guide: new SiteAddress(`${PRODUCTION_ORIGIN}/guide`, { trailingSlash: true }),
    docs: new SiteAddress(`${PRODUCTION_ORIGIN}/docs`, { trailingSlash: false })
} as const;

export const NEXT_GUIDE = PRODUCTION_SITES.guide.withOrigin(NEXT_ORIGIN);

// prereleases publish from the next branch. site-deploy.yml deploys next.seedcord.org from that branch
export function releaseSites(version: string): { guide: SiteAddress; telemetry: string } {
    const isPrerelease = version.includes('-');
    return {
        guide: isPrerelease ? NEXT_GUIDE : PRODUCTION_SITES.guide,
        telemetry: `${isPrerelease ? NEXT_ORIGIN : PRODUCTION_ORIGIN}/telemetry`
    };
}
