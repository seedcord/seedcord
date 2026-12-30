import { REST } from '@discordjs/rest';

import type { TestSession } from '#src/session/TestSession';
import type { APIUser } from 'discord-api-types/v10';

export function restOf(session: TestSession, user: APIUser): REST {
    const rest = new REST({
        // these two intervals are off because discord.advance() stops at every timer
        hashSweepInterval: 0,
        handlerSweepInterval: 0,
        // the default of 15 seconds is too short because a request also waits for the bot's handlers
        timeout: 24 * 60 * 60 * 1000,
        makeRequest: (url, init) =>
            session.change(`${user.username} called ${new URL(url).pathname}`, () =>
                session.discord.fetchAs(user, url, init)
            )
    });
    // the client throws without a token. the fake doesn't read it
    return rest.setToken(user.username);
}
