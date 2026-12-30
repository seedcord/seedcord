import { paint } from '@seedcord/errors';
import { CookieJar } from 'tough-cookie';

import { pathOf } from '#src/discord/ApiRequest';
import { setupProblem } from '#src/setupProblem';

import type { TestSession } from './TestSession';
import type { APIUser } from 'discord-api-types/v10';

// https://fetch.spec.whatwg.org/#http-redirect-fetch has the same limit
const MAX_REDIRECTS = 20;
const BECOMES_GET = new Map<string, readonly string[]>(
    Object.entries({ 301: ['POST'], 302: ['POST'], 303: ['POST', 'PUT', 'PATCH', 'DELETE'], 307: [], 308: [] })
);
const BODY_HEADERS = ['content-encoding', 'content-language', 'content-length', 'content-location', 'content-type'];

type SameSite = 'strict' | 'lax';

export class Browser {
    private readonly jar = new CookieJar();

    constructor(
        private readonly session: TestSession,
        private readonly user: APIUser
    ) {}

    public async visit(target: string | URL | Request, init?: RequestInit): Promise<Response> {
        let request = new Request(target instanceof Request ? target : new URL(target, this.session.url), init);
        if (!this.canOpen(new URL(request.url))) {
            const { origin } = this.session.url;
            throw setupProblem(
                `visit() only opens the bot's own pages at ${paint.sky(origin)} and Discord's login page. ${paint.sky(request.url)} is on another website.`
            );
        }
        const isManual = request.redirect === 'manual';
        let sameSite: SameSite = 'strict';
        for (let hops = 0; hops <= MAX_REDIRECTS; hops += 1) {
            // a browser doesn't send a SameSite=Strict cookie when another website opens the page
            if (isConsentPage(new URL(request.url))) sameSite = 'lax';
            const response = await this.send(request, sameSite);
            const next = isManual ? undefined : this.redirectOf(request, response);
            if (!next) {
                // both are empty on a new Response() because only fetch() sets them
                return Object.defineProperties(response, {
                    url: { value: request.url },
                    redirected: { value: hops > 0 }
                });
            }
            request = next;
        }
        throw setupProblem(
            `${paint.sky(request.url)} is still a redirect after ${String(MAX_REDIRECTS)} others. A browser gives up there.`
        );
    }

    // the bot can't answer a request to another website
    private canOpen(url: URL): boolean {
        return url.origin === this.session.url.origin || isConsentPage(url);
    }

    private async send(request: Request, sameSiteContext: SameSite): Promise<Response> {
        const url = new URL(request.url);
        if (isConsentPage(url)) return this.session.discord.openLogin(this.user, request.url);

        const cookies = await this.jar.getCookieString(url.href, { sameSiteContext });
        // a clone because a redirect can need the request's body again
        const withCookies = request.clone();
        if (cookies !== '') withCookies.headers.set('cookie', cookies);
        const response = await this.session.request(`${this.user.username} opened ${url.pathname}`, withCookies);
        for (const cookie of response.headers.getSetCookie()) {
            // a real browser skips a cookie that it can't store and still shows the page
            await this.jar.setCookie(cookie, url.href, { ignoreError: true });
        }
        return response;
    }

    private redirectOf(request: Request, { status, headers }: Response): Request | undefined {
        const location = headers.get('location');
        const becomesGet = BECOMES_GET.get(String(status));
        if (location === null || becomesGet === undefined) return undefined;
        const next = new URL(location, request.url);
        if (!this.canOpen(next)) return undefined;
        if (!becomesGet.includes(request.method)) return new Request(next, request);
        const kept = new Headers(request.headers);
        for (const name of BODY_HEADERS) kept.delete(name);
        return new Request(next, { headers: kept });
    }
}

function isConsentPage(url: URL): boolean {
    return url.hostname === 'discord.com' && pathOf(url) === '/oauth2/authorize';
}
