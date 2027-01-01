import { keyBy } from 'es-toolkit/array/keyBy';
import { mapValues } from 'es-toolkit/object/mapValues';

export const PREVIEW_APPS = [
    {
        name: 'home',
        paths: ['apps/home/', 'tooling/ui/', 'tooling/brand/'],
        urlPath: '/',
        routePath: '/*'
    },
    {
        name: 'guide',
        paths: [
            'apps/guide/',
            'tooling/ui/',
            'tooling/brand/',
            'tooling/docs-search/',
            'scripts/src/guide/',
            'scripts/src/lib/CloudflareApi.ts'
        ],
        urlPath: '/guide/',
        routePath: '/guide*'
    }
] as const;

export type PreviewApp = (typeof PREVIEW_APPS)[number];

interface PreviewTarget {
    worker: string;
    route: string;
    url: string;
}

// the deploy step, the build, and the cleanup read worker names and urls from here
export class PreviewSite {
    static readonly ENVIRONMENT = 'preview';

    readonly host: string;

    constructor(private readonly pull: number) {
        this.host = `pr${String(pull)}.seedcord.org`;
    }

    get origin(): string {
        return `https://${this.host}`;
    }

    worker(app: PreviewApp['name']): string {
        return `seedcord-${app}-pr${String(this.pull)}`;
    }

    targets(): Record<PreviewApp['name'], PreviewTarget> {
        return mapValues(
            keyBy(PREVIEW_APPS, ({ name }) => name),
            ({ name, urlPath, routePath }) => ({
                worker: this.worker(name),
                route: this.host + routePath,
                url: this.origin + urlPath
            })
        );
    }
}
