import { BRAND_COLORS } from '@seedcord/brand';
import { GUIDE } from '@seedcord/ui';
import { OgPageCard } from '@seedcord/ui/cards/OgCard';
import { loadOgFonts, OG_SIZE } from '@seedcord/ui/cards/og';
import { CARD } from '@seedcord/ui/site/PageAsset';
import { notFound } from 'next/navigation';
import { ImageResponse } from 'takumi-js/response';

import { pillFor } from '#lib/og/card';
import { PageAssetRoute } from '#lib/PageAssetRoute';
import { SITE_DESCRIPTION } from '#lib/site';

export const dynamic = 'force-static';

const ROUTE = new PageAssetRoute(CARD);

export function generateStaticParams(): { slug: string[] }[] {
    return ROUTE.staticParams();
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string[] }> }): Promise<Response> {
    const page = await ROUTE.pageAt(params);
    if (!page) notFound();

    return new ImageResponse(
        <OgPageCard
            pill={pillFor(page)}
            accent={BRAND_COLORS.seedDark}
            meta={[]}
            name={page.data.title}
            description={page.data.description ?? SITE_DESCRIPTION}
            domain={GUIDE.label}
        />,
        { ...OG_SIZE, fonts: loadOgFonts() }
    );
}
