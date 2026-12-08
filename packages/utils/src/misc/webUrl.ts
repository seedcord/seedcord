const WEB_PROTOCOLS = new Set(['http:', 'https:']);

// URL.parse accepts 'localhost:3000' and reads `localhost:` as its scheme
export function webUrl(address: string): URL | undefined {
    const url = URL.parse(address);
    return url !== null && WEB_PROTOCOLS.has(url.protocol) ? url : undefined;
}
