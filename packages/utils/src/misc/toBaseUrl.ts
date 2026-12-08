// new URL(path, base) replaces the base's last path segment unless the base path ends in a slash
export function toBaseUrl(address: string | URL): URL {
    const url = new URL(address);
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url;
}
