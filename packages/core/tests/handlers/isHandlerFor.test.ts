import { describe, expect, it } from 'vite-plus/test';

import { storeInteractionRoute } from '#decorators/interactionRoutes';
import { registerEvent } from '#decorators/registerEvent';
import { EventHandler } from '#src/handlers/event/EventHandler';
import { SlashHandler } from '#src/handlers/interaction/SlashHandler';
import { isHandlerFor } from '#src/handlers/isHandlerFor';
import { HandlerTransport, InteractionKind } from '#src/metadataKeys';

import type { SharedLens } from '#src/handlers/HandlerLens';

abstract class GatewaySlash extends SlashHandler<never> {
    public static override readonly [HandlerTransport] = 'gateway';
}

// eslint-disable-next-line @seedcord/interaction-handler-missing-route -- storeInteractionRoute below writes the route
class Bound extends GatewaySlash {
    public execute(): void {}
}

// eslint-disable-next-line @seedcord/interaction-handler-missing-route -- storeInteractionRoute below writes the route
class Shared extends SlashHandler<never> {
    public execute(): void {}
}

storeInteractionRoute(InteractionKind.Slash, 'bound', Bound);
storeInteractionRoute(InteractionKind.Slash, 'shared', Shared);

interface GreetLens extends SharedLens {
    readonly events: { greet: [name: string] };
}

abstract class GatewayEvent<Names extends 'greet'> extends EventHandler<Names, GreetLens> {
    public static override readonly [HandlerTransport] = 'gateway';
}

@registerEvent<GreetLens, [['greet']]>([['greet']])
// eslint-disable-next-line @seedcord/event-handler-missing-register-event -- registerEvent is the core body that @RegisterEvent calls
class Greet extends GatewayEvent<'greet'> {
    public execute(): void {}
}

describe('isHandlerFor', () => {
    it('loads a handler bound to a transport only on that transport', () => {
        expect(isHandlerFor(Bound, 'gateway', 'interaction')).toBe(true);
        expect(isHandlerFor(Bound, 'http', 'interaction')).toBe(false);
    });

    it('loads a handler that extends the core base on either transport', () => {
        expect(isHandlerFor(Shared, 'gateway', 'interaction')).toBe(true);
        expect(isHandlerFor(Shared, 'http', 'interaction')).toBe(true);
    });

    it('loads a bound event handler only on its transport, and never as an interaction handler', () => {
        expect(isHandlerFor(Greet, 'gateway', 'event')).toBe(true);
        expect(isHandlerFor(Greet, 'http', 'event')).toBe(false);
        expect(isHandlerFor(Greet, 'gateway', 'interaction')).toBe(false);
    });
});
