import { describe, expect, it } from 'vite-plus/test';

import { webUrl } from '#src/misc/webUrl';

describe('webUrl', () => {
    it('parses an http or https address', () => {
        expect(webUrl('http://localhost:4318')?.href).toBe('http://localhost:4318/');
        expect(webUrl('https://otlp.example.com/v1')?.href).toBe('https://otlp.example.com/v1');
    });

    it('rejects an address without a web scheme, like host:port', () => {
        expect(webUrl('localhost:4318')).toBeUndefined();
        expect(webUrl('ftp://example.com')).toBeUndefined();
        expect(webUrl('not a url')).toBeUndefined();
    });
});
