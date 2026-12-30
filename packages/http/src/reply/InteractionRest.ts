import type { REST, RequestData, RouteLike } from '@discordjs/rest';
import type { Except } from 'type-fest';

type InteractionRequest = Except<RequestData, 'auth'>;

// Discord answers 401 once an interaction's token expires, after 15 minutes.
// @discordjs/rest clears the bot's token on a 401 unless the request has auth: false
//
export class InteractionRest {
    public constructor(private readonly rest: REST) {}

    // Discord also has a GET for replies, but seedcord never reads one back

    public post(route: RouteLike, request: InteractionRequest): Promise<unknown> {
        return this.rest.post(route, { ...request, auth: false });
    }

    public patch(route: RouteLike, request: InteractionRequest): Promise<unknown> {
        return this.rest.patch(route, { ...request, auth: false });
    }

    public delete(route: RouteLike): Promise<unknown> {
        return this.rest.delete(route, { auth: false });
    }
}
