import { REST } from '@discordjs/rest';
import { HostPlugins } from '@seedcord/types/internal';
import { vi } from 'vite-plus/test';

import { Plugin } from '#src/plugin/Plugin';
import { Bus } from '#subscribers/Bus';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { CommandBody } from '#src/commands/putCommands';
import type { CommandsConfig } from '@seedcord/types';
import type { Mock } from 'vite-plus/test';

export const APP_ID = 'app-1';

interface RegistryCoreOptions {
    commands: CommandsConfig;
    put?: Mock;
    get?: Mock;
    host?: TestPluginHost | undefined;
}

export function registryCore({
    commands,
    put = vi.fn().mockResolvedValue([]),
    get = vi.fn().mockResolvedValue([]),
    host = new TestPluginHost()
}: RegistryCoreOptions): CoreBase {
    const rest = new REST();
    rest.put = put;
    rest.get = get;
    // justified: CommandRegistry reads only these members off core
    const core = {
        config: { bot: { commands } },
        rest,
        applicationId: APP_ID,
        [HostPlugins]: host[HostPlugins]
    } as CoreBase;
    return Object.assign(core, { bus: new Bus(core) });
}

export function preparing(prepare: (commands: readonly CommandBody[]) => void): TestPluginHost {
    return new TestPluginHost().attach(
        'prepare',
        class extends Plugin {
            public override prepareCommands(commands: readonly CommandBody[]): void {
                prepare(commands);
            }
        }
    );
}
