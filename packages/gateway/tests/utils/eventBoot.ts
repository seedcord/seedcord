import { dispatcherOf } from '#tests/utils/dispatcherOf';
import { testConfig } from '#tests/utils/test-config';
import { it } from '#tests/utils/test-env';

import type { Seedcord } from '#src/Seedcord';

// a global is the only channel back to the test since the fixture compiles into a temp dir
export function fireCalls(): string[] {
    return (globalThis as { fireCalls?: string[] }).fireCalls ?? [];
}

type Boot = (
    handlers: string,
    middlewares?: string,
    attach?: (bot: Seedcord) => void
) => Promise<ReturnType<typeof dispatcherOf>>;

export const withBoot = it.extend<{ boot: Boot }>({
    boot: async ({ testEnv, seedcordWith }, use) => {
        await use(async (handlers, middlewares, attach) => {
            await testEnv.createFile('events/Handler.ts', handlers);
            if (middlewares) await testEnv.createFile('event-mw/Mw.ts', middlewares);

            const config = testConfig({
                events: testEnv.resolvePath('events'),
                ...(middlewares && { eventMiddlewares: testEnv.resolvePath('event-mw') })
            });

            const bot = seedcordWith(config);
            attach?.(bot);
            const events = dispatcherOf(bot);
            await events.init();
            return events;
        });
    }
});
