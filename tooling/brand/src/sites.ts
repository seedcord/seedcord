export class SiteAddress {
    readonly url: string;

    constructor(url: string) {
        this.url = url.replace(/\/+$/, '');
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
    home: new SiteAddress(PRODUCTION_ORIGIN),
    guide: new SiteAddress(`${PRODUCTION_ORIGIN}/guide`),
    docs: new SiteAddress(`${PRODUCTION_ORIGIN}/docs`)
} as const;

export const NEXT_GUIDE = new SiteAddress(`${NEXT_ORIGIN}${PRODUCTION_SITES.guide.path}`);

// prereleases publish from the next branch. site-deploy.yml deploys next.seedcord.org from that branch
export function releaseSites(version: string): { guide: SiteAddress; telemetry: string } {
    const isPrerelease = version.includes('-');
    return {
        guide: isPrerelease ? NEXT_GUIDE : PRODUCTION_SITES.guide,
        telemetry: `${isPrerelease ? NEXT_ORIGIN : PRODUCTION_ORIGIN}/telemetry`
    };
}
