import { ATTR_HTTP_REQUEST_METHOD, ATTR_HTTP_RESPONSE_STATUS_CODE } from '@opentelemetry/semantic-conventions';

import { ATTR, METRIC } from './names';

import type { Meter } from '@opentelemetry/api';
import type { CoreBase } from '@seedcord/core';

// the handler parameter types name only the fields it reads, and discord.js's APIRequest,
// ResponseLike, and RateLimitData each carry them
interface ResponseEvent {
    readonly route: string;
    readonly method: string;
}

/**
 * Counts discord.js's own REST events: one request counter by route and status, and one counter for
 * the rate limits that were hit. Returns a function that unsubscribes both listeners.
 */
export function countRestRequests(meter: Meter, rest: CoreBase['rest']): () => void {
    const requests = meter.createCounter(METRIC.restRequests);
    const rateLimited = meter.createCounter(METRIC.restRateLimited);

    const onResponse = (request: ResponseEvent, response: { readonly status: number }): void => {
        requests.add(1, {
            [ATTR.route]: request.route,
            [ATTR_HTTP_REQUEST_METHOD]: request.method,
            [ATTR_HTTP_RESPONSE_STATUS_CODE]: response.status
        });
    };
    const onRateLimited = (info: { readonly route: string }): void => {
        rateLimited.add(1, { [ATTR.route]: info.route });
    };

    rest.on('response', onResponse);
    rest.on('rateLimited', onRateLimited);
    return () => {
        rest.off('response', onResponse);
        rest.off('rateLimited', onRateLimited);
    };
}
