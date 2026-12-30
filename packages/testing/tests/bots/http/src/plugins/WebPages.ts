import { Plugin } from '@seedcord/http';

export class WebPages extends Plugin {
    public override async fetch(request: Request): Promise<Response | undefined> {
        const { pathname, searchParams } = new URL(request.url);
        if (pathname === '/app/redirect') {
            const status = Number(searchParams.get('status'));
            return new Response(null, { status, headers: { location: '/app/echo' } });
        }
        if (pathname !== '/app/echo') return undefined;
        const { cookie: cookies = '', ...headers } = Object.fromEntries(request.headers);
        return Response.json({ method: request.method, body: await request.text(), cookies, headers });
    }
}
