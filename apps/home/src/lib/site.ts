import { OG_SIZE } from '@seedcord/ui/cards';
import { HOME } from '@seedcord/ui/site';
import { upperFirst } from 'es-toolkit/string/upperFirst';

export { DISCORD_URL } from '@seedcord/brand';
export { AUTHOR_GITHUB_URL, AUTHOR_URL, GUIDE_URL, NPM_ORG_URL, REPO_URL } from '@seedcord/ui/site';

export const SITE_URL = HOME.url;
export const SITE_NAME = 'seedcord';
export const SITE_KIND = 'the TypeScript framework for Discord bots';
const SITE_HEADLINE = 'The whole Discord bot, typed end to end';
export const SITE_OPENING = upperFirst(SITE_KIND);
export const SITE_DESCRIPTION = `${SITE_OPENING}, typed end to end, with generated slash-option types, typed customIds, reusable checks, any Vite plugin, hot reload, and a lot more.`;
export const NPM_URL = 'https://www.npmjs.com/package/seedcord';
export const ROADMAP_URL = 'https://github.com/orgs/seedcord/projects/1';
export const CDN_URL = 'https://cdn.seedcord.org';
export const ENVAPT_URL = 'https://envapt.materwelon.dev';
export const VITE_PLUGINS_URL = 'https://vite.dev/plugins/';

export function canonicalUrl(path: string): string {
    return HOME.at(path);
}

export const OG_SCALE = 3;

export const DEFAULT_OG_IMAGE = {
    url: '/og.png',
    width: OG_SIZE.width * OG_SCALE,
    height: OG_SIZE.height * OG_SCALE,
    alt: `A seedcord card. The materwelon mark sits above the headline ${SITE_HEADLINE}, with pnpm create seedcord in the footer`
};
