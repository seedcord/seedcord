import { toBaseUrl } from '@seedcord/utils/internal/http';
import { trimStart } from 'es-toolkit/string/trimStart';

// a bot can be hosted under a path, like https://example.com/bot. some proxies pass the request on as
// /bot/oauth/callback, and some cut the /bot part off first. matches() accepts both.

export class MountedPath {
    public readonly url: URL;
    private readonly unprefixed: string;

    constructor(baseUrl: string | URL, path: string) {
        const base = toBaseUrl(baseUrl);
        // a path that starts with a slash would replace the whole base path
        const route = trimStart(path, '/');

        this.url = new URL(route, base);
        this.unprefixed = `/${route}`;
    }

    public matches(pathname: string): boolean {
        return pathname === this.url.pathname || pathname === this.unprefixed;
    }
}
