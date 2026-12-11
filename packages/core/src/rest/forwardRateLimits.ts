import { paint } from '@seedcord/errors';

import { lazyLogger } from '#src/miscellaneous/lazyLogger';
import { readableRoute } from '#src/rest/readableRoute';
import { PublishDefault } from '#subscribers/publishDefault';

import type { Bus } from '#subscribers/Bus';
import type { REST } from '@discordjs/rest';

const logger = lazyLogger('REST', { channel: 'bot' });

// @discordjs/rest waits out a rate limit without logging anything
export function forwardRateLimits(rest: REST, bus: Bus): void {
    rest.on('rateLimited', ({ method: given, route: bucket, global, retryAfter }) => {
        // a request() call without a method reports 'get' in lowercase. get() and the other helpers pass uppercase
        const method = given.toUpperCase();
        const route = readableRoute(bucket);
        bus[PublishDefault]('rateLimited', { method, route, global, retryAfter });
        logger().debug(
            `waiting ${paint.iris(`${String(retryAfter)}ms`)} on a Discord rate limit for ${paint.sky(`${method} ${route}`)}`
        );
    });
}
