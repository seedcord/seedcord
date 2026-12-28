import { agentLinkHeader, keepAgentTextOutOfSearch } from '@seedcord/ui/agents';
import { fetchAsset, type Assets } from '@seedcord/ui/site/fetchAsset';
import { HttpStatus } from '@seedcord/utils/internal/http';

interface Env {
    ASSETS: Assets;
}

// every other host gets an X-Robots-Tag noindex to keep duplicates out of Google because it serves the same content
const PRODUCTION_HOST = 'seedcord.org';
const WWW_HOST = `www.${PRODUCTION_HOST}`;

const LINK_HEADER = agentLinkHeader('home');

// cloudflare serves the extension-less file next writes here without a content-type
const ICON_PATH = '/icon';

const handler = {
    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url);
        if (url.hostname === WWW_HOST) {
            url.hostname = PRODUCTION_HOST;
            return Response.redirect(url.toString(), HttpStatus.MovedPermanently);
        }

        const asset = await fetchAsset(env.ASSETS, request);

        const isHtml = (asset.headers.get('content-type') ?? '').includes('text/html');
        const isProduction = url.hostname === PRODUCTION_HOST;
        const isIcon = url.pathname === ICON_PATH;

        const response = new Response(asset.body, asset);
        if (isIcon) response.headers.set('Content-Type', 'image/png');
        if (isHtml) response.headers.set('Link', LINK_HEADER);
        keepAgentTextOutOfSearch(response.headers);
        if (!isProduction) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
        return response;
    }
};

export default handler;
