import path from 'node:path';

import { captureLogs } from '@seedcord/logger/internal';
import { Routes } from 'discord-api-types/v10';
import { describe, expect, it, vi } from 'vite-plus/test';

import { BuilderComponent } from '#components/Component';
import { RegisterCommand } from '#decorators/Command';
import { setDevChannel } from '#hmr/devChannel';
import { CommandRegistry } from '#src/commands/CommandRegistry';
import { GLOBAL_ID } from '#src/commands/scopes';
import { contributing, replacePlugin } from '#tests/utils/contributing';
import { fakeCliChannel } from '#tests/utils/fakeCliChannel';
import { registryCore } from '#tests/utils/registryCore';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CommandBody } from '#src/commands/putCommands';
import type { Bus } from '#subscribers/Bus';
import type { FakeCliChannel } from '#tests/utils/fakeCliChannel';
import type { CommandsConfig } from '@seedcord/types';
import type { Mock } from 'vite-plus/test';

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

interface RegistryBot {
    registry: CommandRegistry;
    put: Mock;
    bus: Bus;
}

function botOn(host: TestPluginHost, commands: CommandsConfig = { path: FIXTURE }): RegistryBot {
    const put = vi.fn().mockResolvedValue([]);
    const core = registryCore({ commands, put, host });
    return { registry: new CommandRegistry(core), put, bus: core.bus };
}

function registryOn(host: TestPluginHost): CommandRegistry {
    return botOn(host).registry;
}

function globalNames(registry: CommandRegistry): string[] {
    return (registry.scopedCommands.get(GLOBAL_ID) ?? []).map(({ name }) => name).toSorted();
}

const SAVED_PLUGIN = path.join(FIXTURE, '..', 'Polls.ts');

// the channel closes before refresh() because a deploy waits for the CLI to answer read-deployed
async function saveUnderDev(
    registry: CommandRegistry,
    file: string,
    affectedModules?: string[]
): Promise<FakeCliChannel['sent']> {
    const cli = fakeCliChannel();
    setDevChannel(cli.channel);
    using _open = { [Symbol.dispose]: () => setDevChannel(undefined) };
    await registry.onHmr({ file, type: 'update', ...(affectedModules && { affectedModules }) });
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

        replacePlugin(host, 'polls', contributing(VoteCommand));
        const sent = await saveUnderDev(registry, SAVED_PLUGIN);

        expect(sent).toEqual([['seedcord:commands-update-prompt', { files: ['polls plugin'] }]]);
        expect(globalNames(registry)).toEqual(['bare', 'poll']);

        await registry.refresh();

        expect(globalNames(registry)).toEqual(['bare', 'vote']);
    });

    it("doesn't send the prompt again when you save an unrelated file while a plugin change waits", async () => {
        const host = new TestPluginHost().attach('polls', contributing(PollCommand));
        const registry = registryOn(host);
        await registry.init();

        replacePlugin(host, 'polls', contributing(VoteCommand));
        await saveUnderDev(registry, SAVED_PLUGIN);
        const sent = await saveUnderDev(registry, path.join(FIXTURE, '..', 'handlers', 'Poll.ts'));

        expect(sent).toEqual([]);
    });

    it('reloads a folder command that a plugin save affected after you save an unrelated file', async () => {
        const host = new TestPluginHost().attach('polls', contributing(PollCommand));
        const registry = registryOn(host);
        await registry.init();
        using logs = captureLogs();

        replacePlugin(host, 'polls', contributing(VoteCommand));
        await saveUnderDev(registry, SAVED_PLUGIN, [SAVED_PLUGIN, path.join(FIXTURE, 'Bare.ts')]);
        await saveUnderDev(registry, path.join(FIXTURE, '..', 'handlers', 'Poll.ts'));
        await registry.refresh();

        expect(logs.at('debug').some((line) => line.includes('Reloaded') && line.includes('Bare.ts'))).toBe(true);
    });

    it('keeps the old commands and skips the deploy when you decline the refresh', async () => {
        const host = new TestPluginHost().attach('polls', contributing(PollCommand));
        const { registry, put } = botOn(host);
        await registry.init();

        replacePlugin(host, 'polls', contributing(VoteCommand));
        await saveUnderDev(registry, SAVED_PLUGIN);
        await registry.refresh(false);

        expect(globalNames(registry)).toEqual(['bare', 'poll']);
        expect(put).not.toHaveBeenCalled();
    });

    it('reloads a saved command file once after a refresh that a plugin change also asked for', async () => {
        const host = new TestPluginHost().attach('polls', contributing(PollCommand));
        const registry = registryOn(host);
        await registry.init();
        using logs = captureLogs();

        replacePlugin(host, 'polls', contributing(VoteCommand));
        await saveUnderDev(registry, path.join(FIXTURE, 'Bare.ts'));
        await registry.refresh();

        expect(logs.at('debug').filter((line) => line.includes('Reloaded') && line.includes('Bare.ts'))).toHaveLength(
            1
        );
    });

    it("doesn't prompt when the reloaded plugin contributes the same commands", async () => {
        const host = new TestPluginHost().attach('polls', contributing(PollCommand));
        const registry = registryOn(host);
        await registry.init();

        replacePlugin(host, 'polls', contributing(PollCommand));
        const sent = await saveUnderDev(registry, SAVED_PLUGIN);

        expect(sent).toEqual([]);
        expect(globalNames(registry)).toEqual(['bare', 'poll']);
    });
});

describe('CommandRegistry without a commands folder', () => {
    it("deploys a plugin's commands", async () => {
        const { registry, put } = botOn(new TestPluginHost().attach('polls', contributing(PollCommand)), {
            path: null
        });

        await registry.deploy(new AbortController().signal, {});

        expect(put.mock.calls.map(([route]: unknown[]) => route)).toEqual([Routes.applicationCommands('app-1')]);
        expect(put.mock.calls.map(([, options]) => (options as { body: CommandBody[] }).body[0]?.name)).toEqual([
            'poll'
        ]);
    });

    it("deploys a plugin's bare command to the bot's guilds", async () => {
        @RegisterCommand()
        class TagCommand extends BuilderComponent<'command'> {
            constructor() {
                super('command');
                this.instance.setName('tag').setDescription('Shows a tag');
            }
        }
        const host = new TestPluginHost().attach('tags', contributing(TagCommand));
        const { registry, put } = botOn(host, { path: null, guilds: ['111'] });

        await registry.deploy(new AbortController().signal, {});

        expect(put.mock.calls.map(([route]: unknown[]) => route)).toContain(
            Routes.applicationGuildCommands('app-1', '111')
        );
    });

    it("doesn't log the loaded commands without a contributed command", async () => {
        const { registry } = botOn(new TestPluginHost(), { path: null });
        using logs = captureLogs();

        await registry.init();

        expect(logs.at('debug').filter((line) => line.includes('Loaded commands'))).toEqual([]);
    });

    it('deploys after you answer the prompt for the first command a reloaded plugin adds', async () => {
        const host = new TestPluginHost().attach('polls', contributing());
        const { registry, put } = botOn(host, { path: null });
        const cli = fakeCliChannel();
        setDevChannel(cli.channel);
        using _closed = { [Symbol.dispose]: () => setDevChannel(undefined) };
        await registry.init();
        replacePlugin(host, 'polls', contributing(PollCommand));
        await registry.onHmr({ file: SAVED_PLUGIN, type: 'update' });
        // closed so the deploy doesn't wait for this fake CLI to answer read-deployed
        setDevChannel(undefined);

        cli.sends('seedcord:refresh-commands', { shouldRefresh: true });

        await vi.waitFor(() => expect(put).toHaveBeenCalled());
    });

    it("doesn't deploy without a contributed command", async () => {
        const { registry, put, bus } = botOn(new TestPluginHost(), { path: null });
        const deployed = vi.fn();
        bus.on('commandsDeployed', deployed);

        await registry.deploy(new AbortController().signal, {});

        expect(put).not.toHaveBeenCalled();
        expect(deployed).not.toHaveBeenCalled();
    });
});
