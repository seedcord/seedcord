import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { HostPlugins } from '@seedcord/types/internal';
import { isPlainObject } from '@seedcord/utils/internal';

import { reportUnknownFault } from '#src/notices/reportUnknownFault';
import { waitUntil } from '#src/requestScope';

import type { CoreBase } from '#interfaces/CoreBase';
import type { RestEvent } from './RestEvent';
import type { InternalRequest, REST } from '@discordjs/rest';

// generateRouteData is private and @internal in @discordjs/rest.
// its route matches rateLimited's because the client keys its rate limits by it
function routeOf(rest: REST, { fullRoute, method }: InternalRequest): string {
    const generate: unknown = Reflect.get(rest.constructor, 'generateRouteData');
    const data: unknown = typeof generate === 'function' ? generate.call(rest.constructor, fullRoute, method) : null;
    if (!isPlainObject(data) || typeof data.bucketRoute !== 'string') {
        throw new SeedcordError(SeedcordErrorCode.CoreRestRouteUnavailable);
    }
    return data.bucketRoute;
}

// @discordjs/rest sends every call through queueRequest, discord.js's own included.
// this wraps the instance because discord.js builds the gateway's REST inside Client
export function wrapRestCalls<Rest extends REST>(core: CoreBase, rest: Rest): Rest {
    const queue = rest.queueRequest.bind(rest);
    rest.queueRequest = (request) => {
        const response = core[HostPlugins].around.rest(
            (): RestEvent => ({ method: request.method, route: routeOf(rest, request), query: request.query }),
            () => queue(request),
            {
                fail: (caught) => {
                    throw caught;
                },
                report: (caught) => reportUnknownFault(core, caught, 'aroundRest')
            }
        );
        // whoever called rest already gets the error. waitUntil would report it a second time
        waitUntil(response.catch(() => undefined));
        return response;
    };
    return rest;
}
