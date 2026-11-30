import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { CommandRegistry } from '#src/commands/CommandRegistry';
import { GLOBAL_ID } from '#src/commands/scopes';
import { registryCore } from '#tests/utils/registryCore';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'commands');

function registryWith(guilds?: string[]): CommandRegistry {
    return new CommandRegistry(registryCore({ commands: guilds ? { path: FIXTURE, guilds } : { path: FIXTURE } }));
}

describe('CommandRegistry.init', () => {
    it('loads a command without a scope into every configured guild', async () => {
        const registry = registryWith(['111', '222']);

        await registry.init();

        expect(registry.scopedCommands.get('111')?.map((command) => command.name)).toEqual(['bare']);
        expect(registry.scopedCommands.get('222')?.map((command) => command.name)).toEqual(['bare']);
        expect(registry.scopedCommands.has(GLOBAL_ID)).toBe(false);
    });

    it('loads a command without a scope globally when the config has an empty guild list', async () => {
        const registry = registryWith();

        await registry.init();

        expect([...registry.scopedCommands.keys()]).toEqual([GLOBAL_ID]);
        expect(registry.scopedCommands.get(GLOBAL_ID)?.map((command) => command.name)).toEqual(['bare']);
    });
});
