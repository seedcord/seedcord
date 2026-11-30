import { API } from '@discordjs/core/http-only';
import { describe, expect, it } from 'vite-plus/test';

import { DispatchContext } from '#src/dispatch/DispatchContext';
import { AutocompleteHandler } from '#src/handlers/interaction/AutocompleteHandler';
import { SlashHandler } from '#src/handlers/interaction/SlashHandler';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { AutocompleteResponder } from '#reply/AutocompleteResponder';
import type { SharedLens } from '#src/handlers/HandlerLens';

declare module '#registries/SlashRegistry' {
    interface SlashRegistry {
        apiprobe: { options: Record<never, never>; cache: undefined };
    }
}

// eslint-disable-next-line @seedcord/interaction-handler-missing-route -- the test constructs it directly
class SlashProbe extends SlashHandler<'apiprobe'> {
    public execute(): void {}

    public exposedApi(): API {
        return this.api;
    }
}

// eslint-disable-next-line @seedcord/interaction-handler-missing-route -- the test constructs it directly
class AutocompleteProbe extends AutocompleteHandler<'apiprobe'> {
    public execute(): void {}

    public exposedApi(): API {
        return this.api;
    }
}

const dispatch = new DispatchContext('slash', 'apiprobe');
// justified: the probes never read the event, sender, or responder
const event = {} as never;
const sender = {} as SharedLens['sender'];
const responder = {} as AutocompleteResponder<SharedLens['choice']>;

describe('InteractionBase.api', () => {
    it('builds the typed api over core.rest', () => {
        const handler = new SlashProbe(event, new TestPluginHost(), dispatch, sender);

        expect(handler.exposedApi()).toBeInstanceOf(API);
    });

    it('shares one api between the handlers of one core', () => {
        const core = new TestPluginHost();
        const slash = new SlashProbe(event, core, dispatch, sender);
        const autocomplete = new AutocompleteProbe(event, core, dispatch, responder);

        expect(slash.exposedApi()).toBe(autocomplete.exposedApi());
    });
});
