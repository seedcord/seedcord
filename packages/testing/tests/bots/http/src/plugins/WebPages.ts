import { BuilderComponent, Plugin, RegisterCommand, SlashHandler, SlashRoute } from '@seedcord/http';

export const STAFF_SERVER = '1195232619718254700';

@RegisterCommand('guild', [STAFF_SERVER])
class Pages extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance.setName('pages').setDescription("List the bot's web pages");
    }
}

@SlashRoute('pages')
class PagesHandler extends SlashHandler<'pages'> {
    public async execute(): Promise<void> {
        await this.reply('/app/echo, /app/redirect');
    }
}

export class WebPages extends Plugin {
    public override readonly contributes = [Pages, PagesHandler];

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
