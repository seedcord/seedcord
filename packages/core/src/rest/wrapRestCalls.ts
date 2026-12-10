import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { HostPlugins } from '@seedcord/types/internal';
import { isPlainObject } from '@seedcord/utils/internal';

import { waitUntil } from '#src/requestScope';
import { readableRoute } from '#src/rest/readableRoute';

import type { CoreBase } from '#interfaces/CoreBase';
import type { RestEvent } from './RestEvent';
import type { InternalRequest, REST } from '@discordjs/rest';

// generateRouteData is private and @internal in @discordjs/rest.
// its route matches rateLimited's because the client keys its rate limits by it
function routeOf(rest: REST, path: string, method: InternalRequest['method']): string {
    const generate: unknown = Reflect.get(rest.constructor, 'generateRouteData');
    const data: unknown = typeof generate === 'function' ? generate.call(rest.constructor, path, method) : null;
    if (!isPlainObject(data) || typeof data.bucketRoute !== 'string') {
        throw new SeedcordError(SeedcordErrorCode.CoreRestRouteUnavailable);
    }
    return readableRoute(data.bucketRoute);
}

function eventOf(rest: REST, { fullRoute, method, query }: InternalRequest): RestEvent {
    // a route can carry its query inline. generateRouteData hides a callback's token only when the route ends in /callback
    const at = fullRoute.indexOf('?');
    if (at === -1) {
        // a copy because @discordjs/rest reads request.query after next() resolves
        return { method, route: routeOf(rest, fullRoute, method), query: query && new URLSearchParams(query) };
    }
    const inline = new URLSearchParams(fullRoute.slice(at + 1));
    for (const [name, value] of query ?? []) inline.append(name, value);
    return { method, route: routeOf(rest, fullRoute.slice(0, at), method), query: inline };
}

// @discordjs/rest sends every call through queueRequest, discord.js's own included.
// this wraps the instance because discord.js builds the gateway's REST inside Client
export function wrapRestCalls<Rest extends REST>(core: CoreBase, rest: Rest): Rest {
    const queue = rest.queueRequest.bind(rest);
    rest.queueRequest = (request) => {
        const response = core[HostPlugins].around.rest(
            () => eventOf(rest, request),
            () => queue(request)
        );
        // whoever called rest already gets the error. waitUntil would report it a second time
        waitUntil(response.catch(() => undefined));
        return response;
    };
    return rest;
}
