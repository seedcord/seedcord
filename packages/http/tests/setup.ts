import { vi } from 'vite-plus/test';

import 'reflect-metadata';

import { clearBakedIds } from '#tests/helpers/bakedIds';
import { clearBuiltFiles } from '#tests/helpers/builtFiles';

import type * as DiscordRest from '@discordjs/rest';

// vi.resetModules doesn't reset globalThis
clearBuiltFiles();
clearBakedIds();

// set before any test because the default reporters read these at registration
process.env.UNKNOWN_EXCEPTION_WEBHOOK_URL ??= 'https://discord.com/api/webhooks/1/aaa';
process.env.HANDLED_EXCEPTION_WEBHOOK_URL ??= 'https://discord.com/api/webhooks/2/bbb';

// a real REST client would post to discord. tests read the clients through restClients()
// a factory that imports a project module caches the engine graph unmocked
vi.mock('@discordjs/rest', async (importOriginal) => {
    const actual = await importOriginal<typeof DiscordRest>();
    class FakeRest {
        public static readonly instances: FakeRest[] = [];
        // core's aroundRest reads the route template off the client's class
        public static readonly generateRouteData: unknown = Reflect.get(actual.REST, 'generateRouteData');
        public readonly get = vi.fn().mockResolvedValue({});
        public readonly post = vi.fn().mockResolvedValue({ resource: { message: { id: 'm-1' } } });
        public readonly patch = vi.fn().mockResolvedValue({ id: 'm-1' });
        public readonly setToken = vi.fn().mockReturnThis();
        public readonly on = vi.fn().mockReturnThis();
        public readonly off = vi.fn().mockReturnThis();
        public readonly clearHashSweeper = vi.fn();
        public readonly clearHandlerSweeper = vi.fn();

        public constructor(public readonly options: Partial<DiscordRest.RESTOptions> = {}) {
            FakeRest.instances.push(this);
        }

        // edge's RequestRest overrides this. an own field would hide that override
        public queueRequest(): Promise<Response> {
            return Promise.resolve(new Response('{}'));
        }
    }
    return { ...actual, REST: FakeRest };
});
