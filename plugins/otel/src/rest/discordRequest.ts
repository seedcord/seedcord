import { ATTR_URL_FULL, ATTR_URL_PATH, ATTR_URL_QUERY } from '@opentelemetry/semantic-conventions';

import { ATTR } from '#src/plugin/names';

import type { Attributes } from '@opentelemetry/api';

const SNOWFLAKE_DIGITS = String.raw`\d{17,20}`;
const SNOWFLAKE = new RegExp(SNOWFLAKE_DIGITS, 'g');
const ID = new RegExp(`^${SNOWFLAKE_DIGITS}$`);
// Discord puts tokens in interaction and webhook paths. a span must never export them
const TOKEN = /[\w-]{60,}/g;
// an emoji in a reaction route would give each emoji its own span name
const REACTION = /\/reactions\/[^/]+/g;

// some callers send @me and @original URL-encoded. one route would get two span names otherwise
const ENCODED_AT = '%40';

function template(text: string): string {
    return text
        .replaceAll(ENCODED_AT, '@')
        .replaceAll(REACTION, '/reactions/{emoji}')
        .replaceAll(TOKEN, '{token}')
        .replaceAll(SNOWFLAKE, '{id}');
}

// a number or a boolean, like limit=100, can't hold user input. keeping it shows what a slow call asked for
const PLAIN = /^(\d+|true|false)$/;

function templateValue(value: string): string {
    if (ID.test(value)) return '{id}';
    // text, like a member search's query, can contain raw user input
    return PLAIN.test(value) ? value : '{value}';
}

function templateQuery(params: URLSearchParams): string {
    return params
        .entries()
        .map(([key, value]) => `${key}=${templateValue(value)}`)
        .toArray()
        .join('&');
}

// undici's own url attributes carry the raw path with its token
export function discordRequest(url: URL, method: string): { readonly name: string; readonly attributes: Attributes } {
    const path = template(url.pathname);
    const query = templateQuery(url.searchParams);
    return {
        name: `${method} ${path}`,
        attributes: {
            [ATTR_URL_FULL]: `${url.origin}${path}${query === '' ? '' : `?${query}`}`,
            [ATTR_URL_PATH]: path,
            [ATTR_URL_QUERY]: query === '' ? undefined : query,
            [ATTR.urlTemplate]: path
        }
    };
}
