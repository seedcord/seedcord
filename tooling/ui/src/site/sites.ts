import { PRODUCTION_ORIGIN, PRODUCTION_SITES } from '@seedcord/brand';

// a path on the current site, like /blog/. a // url points at another host
export const isSitePath = (url: string): boolean => url.startsWith('/') && !url.startsWith('//');

export const absoluteUrl = (url: string, onSite: (path: string) => string): string =>
    isSitePath(url) ? onSite(url) : url;

const ORIGIN = new URL(process.env.NEXT_PUBLIC_SITE_ORIGIN ?? PRODUCTION_ORIGIN).origin;

export const IS_PRODUCTION = ORIGIN === PRODUCTION_ORIGIN;

export const HOME = PRODUCTION_SITES.home.withOrigin(ORIGIN);
export const GUIDE = PRODUCTION_SITES.guide.withOrigin(ORIGIN);

export const HOME_URL = HOME.url;
export const GUIDE_URL = GUIDE.home;

export const REPO_URL = 'https://github.com/seedcord/seedcord';
export const GITHUB_ORG_URL = 'https://github.com/seedcord';
export const NPM_ORG_URL = 'https://www.npmjs.com/org/seedcord';
export const AUTHOR_URL = 'https://materwelon.dev';
export const AUTHOR_GITHUB_URL = 'https://github.com/materwelonDhruv';
