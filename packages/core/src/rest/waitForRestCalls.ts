import { waitUntil } from '#src/requestScope';

import type { REST } from '@discordjs/rest';

// @discordjs/rest sends every call through queueRequest, discord.js's own included.
// this wraps the instance because discord.js builds the gateway's REST inside Client
export function waitForRestCalls<Rest extends REST>(rest: Rest): Rest {
    const queue = rest.queueRequest.bind(rest);
    rest.queueRequest = (request) => {
        const response = queue(request);
        // waitUntil only waits for the call to end. the error already reaches whoever called rest.
        // waitUntil would report the same error again as an unknownException
        waitUntil(
            response.then(
                () => undefined,
                () => undefined
            )
        );
        return response;
    };
    return rest;
}
