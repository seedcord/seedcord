import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { ATTR_URL_FULL, ATTR_URL_PATH } from '@opentelemetry/semantic-conventions';
import { ATTR_URL_TEMPLATE } from '@opentelemetry/semantic-conventions/incubating';

import type { Attributes } from '@opentelemetry/api';
import type { UndiciRequest } from '@opentelemetry/instrumentation-undici';

// once per process: the preload entry can register the instrumentation before the bot loads, and a
// second registration would double every span
let activeDisabler: (() => void) | undefined;

/**
 * Registers undici's instrumentation once per process. The disabler comes back only to the caller
 * that registered, which is how the plugin stops its own registration without touching the preload's.
 */
export function registerRestInstrumentation(): (() => void) | undefined {
    if (activeDisabler !== undefined) return undefined;
    activeDisabler = registerInstrumentations({ instrumentations: [restInstrumentation()] });
    return () => {
        activeDisabler?.();
        activeDisabler = undefined;
    };
}

// Discord puts snowflake ids and interaction and webhook tokens in its paths. Without a rewrite they
// reach url.full and url.path in plain text, and from there the span name and every dashboard
const SNOWFLAKE = /\d{17,20}/g;
const TOKEN = /[A-Za-z0-9_-]{60,}/g;

/**
 * The path with Discord's ids and tokens replaced by template slots, like
 * `/interactions/{id}/{token}/callback`.
 */
export function discordPathTemplate(path: string): string {
    return path.replaceAll(SNOWFLAKE, '{id}').replaceAll(TOKEN, '{token}');
}

/**
 * The attributes undici's span gets for a Discord request: both url attributes hold the route
 * template, and the hook replaces every id and token before a span processor's `onStart` runs.
 */
export function redactedAttributes(request: UndiciRequest): Attributes {
    const url = parseUrl(request);
    if (url === undefined || !isDiscord(url)) return {};

    const template = discordPathTemplate(url.pathname);
    return {
        [ATTR_URL_FULL]: `${url.origin}${template}`,
        [ATTR_URL_PATH]: template,
        [ATTR_URL_TEMPLATE]: template
    };
}

/** undici's instrumentation, with Discord's requests named by method and route template. */
function restInstrumentation(): UndiciInstrumentation {
    return new UndiciInstrumentation({
        startSpanHook: redactedAttributes,
        // the hook only sets attributes. naming the span needs its own pass
        requestHook: (span, request) => {
            const url = parseUrl(request);
            if (url === undefined || !isDiscord(url)) return;
            span.updateName(`${request.method} ${discordPathTemplate(url.pathname)}`);
        }
    });
}

function parseUrl(request: UndiciRequest): URL | undefined {
    try {
        return new URL(request.path, request.origin);
    } catch {
        return undefined;
    }
}

function isDiscord(url: URL): boolean {
    return url.hostname === 'discord.com' || url.hostname.endsWith('.discord.com');
}
