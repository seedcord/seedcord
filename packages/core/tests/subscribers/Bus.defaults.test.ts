import { describe, it, expect } from 'vite-plus/test';

import { RegisterDefaults, RegisteredCount } from '#subscribers/slots';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { SubscriptionData } from '#subscribers/types/Subscriptions';
import type { RateLimitData } from '@discordjs/rest';

// @discordjs/rest emits this before it waits 59s on the commands route
const COMMANDS_LIMIT: RateLimitData = {
    global: false,
    method: 'PUT',
    url: 'https://discord.com/api/v10/applications/123456789012345678/commands',
    route: '/applications/:id/commands',
    majorParameter: 'global',
    hash: 'abc',
    limit: 2,
    timeToReset: 59_124,
    retryAfter: 59_124,
    sublimitTimeout: 0,
    scope: 'user'
};

describe('Bus defaults', () => {
    // a reporter url error escapes before start() can reset the guard because construction runs inside
    // the host constructor, past the point that sets the singleton guard
    it('waits for the host to ask before it registers the default reporters', () => {
        const { bus } = new TestPluginHost();
        expect(bus[RegisteredCount]).toBe(0);

        bus[RegisterDefaults]();
        expect(bus[RegisteredCount]).toBe(2);
    });

    it('publishes each rate limit that the REST client waits out as rateLimited', () => {
        const host = new TestPluginHost();
        const seen: SubscriptionData<'rateLimited'>[] = [];
        host.bus.on('rateLimited', (data) => seen.push(data));

        host.bus[RegisterDefaults]();
        host.rest.emit('rateLimited', COMMANDS_LIMIT);
        // request() without a method reports a lowercase 'get'
        host.rest.emit('rateLimited', { ...COMMANDS_LIMIT, method: 'get' });
        // Routes.user('@me') sends this. the bus has to get /users/@me
        host.rest.emit('rateLimited', { ...COMMANDS_LIMIT, route: '/users/%40me' });

        expect(seen).toEqual([
            { method: 'PUT', route: '/applications/:id/commands', global: false, retryAfter: 59_124 },
            { method: 'GET', route: '/applications/:id/commands', global: false, retryAfter: 59_124 },
            { method: 'PUT', route: '/users/@me', global: false, retryAfter: 59_124 }
        ]);
    });
});
