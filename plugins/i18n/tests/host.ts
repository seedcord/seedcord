import { MemoryDriver } from '@seedcord/core';
import { PluginHost } from '@seedcord/core/plugin';
import { HostReader } from '@seedcord/types/internal';

import type { CoreBase } from '@seedcord/core';
import type { AnyInteractionReader } from '@seedcord/core/internal';

export class TestHost extends PluginHost<'gateway', 'server'> {
    // justified: nothing under test reads these
    public readonly config = {} as CoreBase['config'];
    public readonly rest = {} as CoreBase['rest'];
    public readonly applicationId = 'app';
    public readonly url = new URL('https://bot.test/');
    // justified: nothing under test dispatches an interaction
    public readonly [HostReader] = {} as AnyInteractionReader;

    constructor() {
        PluginHost.release();
        super('gateway', 'server', new MemoryDriver());
    }
}
