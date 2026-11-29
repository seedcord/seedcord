import { EventEmitter } from 'node:events';
import path from 'node:path';

import { HostPlugins } from '@seedcord/types/internal';
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { BuilderComponent } from '#components/Component';
import { RegisterCommand } from '#decorators/Command';
import { setDevChannel } from '#hmr/devChannel';
import { CommandRegistry } from '#src/commands/CommandRegistry';
import { GLOBAL_ID } from '#src/commands/scopes';
import { Bus } from '#subscribers/Bus';
import { contributing, replaceFirstPlugin } from '#tests/utils/contributing';
import { fakeCliChannel } from '#tests/utils/fakeCliChannel';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { FakeCliChannel } from '#tests/utils/fakeCliChannel';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'commands');

@RegisterCommand('global')
class PollCommand extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance.setName('poll').setDescription('Starts a poll');
    }
}

@RegisterCommand('global')
class VoteCommand extends BuilderComponent<'command'> {
    constructor() {
        super('command');
        this.instance.setName('vote').setDescription('Votes in a poll');
    }
}

function registryOn(host: TestPluginHost): CommandRegistry {
    // justified: the registry reads only these members off core
    const core = {
        config: { bot: { commands: { path: FIXTURE } } },
        rest: Object.assign(new EventEmitter(), { put: vi.fn().mockResolvedValue([]) }),
        applicationId: 'app-1',
        [HostPlugins]: host[HostPlugins]
    } as unknown as { bus: Bus };
    core.bus = new Bus(core as unknown as CoreBase);
    return new CommandRegistry(core as unknown as CoreBase);
}

function globalNames(registry: CommandRegistry): string[] {
    return (registry.scopedCommands.get(GLOBAL_ID) ?? []).map(({ name }) => name).toSorted();
}

function sentToDev(): FakeCliChannel['sent'] {
    const cli = fakeCliChannel();
    setDevChannel(cli.channel);
    onTestFinished(() => setDevChannel(undefined));
    return cli.sent;
}

describe('CommandRegistry with contributed commands', () => {
    it("loads a plugin's commands beside the folder's", async () => {
        const registry = registryOn(new TestPluginHost().attach('polls', contributing(PollCommand)));

        await registry.init();

        expect(globalNames(registry)).toEqual(['bare', 'poll']);
    });

    it('prompts for a refresh after seedcord dev reloads a plugin with new commands, then swaps them', async () => {
        const host = new TestPluginHost().attach('polls', contributing(PollCommand));
        const registry = registryOn(host);
        await registry.init();
        const sent = sentToDev();

        replaceFirstPlugin(host, contributing(VoteCommand));
        await registry.onHmr({ file: path.join(FIXTURE, '..', 'Polls.ts'), type: 'update' });

        expect(sent).toEqual([['seedcord:commands-update-prompt', { files: ['polls plugin'] }]]);
        expect(globalNames(registry)).toEqual(['bare', 'poll']);

        setDevChannel(undefined);
        await registry.refresh();

        expect(globalNames(registry)).toEqual(['bare', 'vote']);
    });

    it("doesn't prompt when the reloaded plugin contributes the same commands", async () => {
        const host = new TestPluginHost().attach('polls', contributing(PollCommand));
        const registry = registryOn(host);
        await registry.init();
        const sent = sentToDev();

        replaceFirstPlugin(host, contributing(PollCommand));
        await registry.onHmr({ file: path.join(FIXTURE, '..', 'Polls.ts'), type: 'update' });

        expect(sent).toEqual([]);
        expect(globalNames(registry)).toEqual(['bare', 'poll']);
    });
});
