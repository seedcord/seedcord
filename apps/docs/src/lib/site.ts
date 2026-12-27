import { PRODUCTION_SITES } from '@seedcord/brand';
import { buildPackageBasePath, DEFAULT_VERSION } from '@seedcord/docs-engine/client';

export const SITE_URL = PRODUCTION_SITES.docs.url;
export const SITE_NAME = 'seedcord';
export const OG_SITE_NAME = 'seedcord documentation'; // reads clearer than plain 'seedcord' on docs link embeds
export const SITE_DESCRIPTION =
    'API documentation for seedcord, the TypeScript framework for Discord bots, typed end to end.';

export function canonicalUrl(path: string): string {
    return PRODUCTION_SITES.docs.page(path);
}

export function latestPackagePath(manifestName: string): string {
    return buildPackageBasePath(manifestName, DEFAULT_VERSION);
}
