import { waitUntil } from '#src/requestScope';

import type { REST } from '@discordjs/rest';

// @discordjs/rest sends every call through queueRequest, discord.js's own included.
// this wraps the instance because discord.js builds the gateway's REST inside Client
export function waitForRestCalls<Rest extends REST>(rest: Rest): Rest {
    const queue = rest.queueRequest.bind(rest);
    rest.queueRequest = (request) => {
        const response = queue(request);
        // whoever called rest already gets the error. waitUntil would report it a second time
        waitUntil(response.catch(() => undefined));
        return response;
    };
    return rest;
}
