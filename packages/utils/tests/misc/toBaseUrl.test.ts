import { describe, expect, it } from 'vite-plus/test';

import { toBaseUrl } from '#src/misc/toBaseUrl';

describe('toBaseUrl', () => {
    it('keeps the last path segment when a relative path resolves against it', () => {
        expect(new URL('v1/traces', toBaseUrl('https://otlp.example.com/otlp')).href).toBe(
            'https://otlp.example.com/otlp/v1/traces'
        );
        expect(new URL('v1/traces', toBaseUrl(new URL('https://otlp.example.com/otlp/'))).href).toBe(
            'https://otlp.example.com/otlp/v1/traces'
        );
    });

    it("doesn't change the URL it was given", () => {
        const given = new URL('https://bot.example.com/discord');

        toBaseUrl(given);

        expect(given.pathname).toBe('/discord');
    });
});
