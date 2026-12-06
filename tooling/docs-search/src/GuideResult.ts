import type { GuideHit } from '#src/guideSections';
import type { SiteAddress } from '@seedcord/brand';

type FoundBy =
    | { by: 'title'; terms: readonly string[] }
    | { by: 'text'; excerpt: string; terms: readonly [string] }
    | { by: 'meaning'; excerpt?: string };

export type GuideResult<Hit extends GuideHit = GuideHit> = Hit & { url: string } & FoundBy;

export const guideResult = <Hit extends GuideHit>(hit: Hit, found: FoundBy, site: SiteAddress): GuideResult<Hit> => ({
    ...hit,
    url: site.at(hit.path),
    ...found
});
