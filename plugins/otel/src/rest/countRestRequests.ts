import { ATTR_HTTP_REQUEST_METHOD, ATTR_HTTP_RESPONSE_STATUS_CODE } from '@opentelemetry/semantic-conventions';

import { ATTR, METRIC } from '#src/plugin/names';

import type { Meter } from '@opentelemetry/api';
import type { CoreBase } from '@seedcord/core';

// @discordjs/rest emits `response` after every attempt, a 429 included, with the bucket route as `route`
export function countRestRequests(meter: Meter, rest: CoreBase['rest']): Disposable {
    const requests = meter.createCounter(METRIC.restRequests);
    const onResponse: Parameters<typeof rest.on<'response'>>[1] = (request, response) =>
        requests.add(1, {
            [ATTR.restRoute]: request.route,
            // otel's semantic conventions use uppercase methods. request() without a method reports 'get'
            [ATTR_HTTP_REQUEST_METHOD]: request.method.toUpperCase(),
            [ATTR_HTTP_RESPONSE_STATUS_CODE]: response.status
        });

    rest.on('response', onResponse);
    return { [Symbol.dispose]: () => rest.off('response', onResponse) };
}
