import { BRAND_COLORS } from '@seedcord/brand';
import { FAVICON_SIZE, MaterwelonFavicon } from '@seedcord/ui/brand/MaterwelonFavicon';
import { ImageResponse } from 'takumi-js/response';

export const dynamic = 'force-static';
export const revalidate = false;

export const contentType = 'image/png';

export default function Icon(): ImageResponse {
    return new ImageResponse(<MaterwelonFavicon ring={BRAND_COLORS.pith} />, FAVICON_SIZE);
}

export { FAVICON_SIZE as size } from '@seedcord/ui/brand/MaterwelonFavicon';
