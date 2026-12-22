import { PRODUCTION_SITES } from '@seedcord/brand';
import { buildPackageBasePath, DEFAULT_VERSION } from '@seedcord/docs-engine/client';

export const SITE_URL = PRODUCTION_SITES.docs.url;
export const SITE_NAME = 'seedcord';
export const OG_SITE_NAME = 'seedcord documentation'; // reads clearer than plain 'seedcord' on docs link embeds
export const SITE_DESCRIPTION =
    'API documentation for seedcord, a TypeScript framework for Discord bots, typed end to end.';

// docs urls never end in a slash, the root included
export function canonicalUrl(path: string): string {
    return PRODUCTION_SITES.docs.at(path.replace(/\/+$/, ''));
}

export function latestPackagePath(manifestName: string): string {
    return buildPackageBasePath(manifestName, DEFAULT_VERSION);
}

export const OG_IMAGE_W = 1200;
export const OG_IMAGE_H = 630;
