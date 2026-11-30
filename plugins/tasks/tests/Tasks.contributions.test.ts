import path from 'node:path';

import { Plugin } from '@seedcord/core/plugin';
import { SeedcordErrorCode } from '@seedcord/errors';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { RegisterTask } from '#src/decorators/RegisterTask';
import { Task } from '#src/Task';
import { Tasks } from '#src/Tasks';
import { FakeDriver, TestHost } from '#tests/utils/host';

const taskFolder = path.resolve(import.meta.dirname, 'fixtures', 'tasks');
const SECOND_MS = 1000;

// a plugin passes its own key because its tasks share one set of keys with the bot's
@RegisterTask('* * * * * *', { key: 'polls-close' })
class ClosePolls extends Task<void, TestHost> {
    public async execute(): Promise<void> {
        Plugin.of<Polls>(this).closed++;
        this.core.runs.push({ task: this.key, trigger: this.trigger, data: this.data });
        await Promise.resolve();
    }
}

class Polls extends Plugin {
    public override readonly contributes = [ClosePolls];
    public closed = 0;
}

// the fixture folder already has a task under this key
@RegisterTask('* * * * * *', { key: 'Tick' })
class ClashingTick extends Task<void, TestHost> {
    public async execute(): Promise<void> {
        await Promise.resolve();
    }
}

class Clashing extends Plugin {
    public override readonly contributes = [ClashingTick];
}

describe('Tasks with tasks that another plugin contributes', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2030-01-15T12:00:00Z'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("runs a contributed cron task beside the folder's own, and of() finds its plugin", async () => {
        const host = new TestHost(new FakeDriver());
        const bot = host.attach('polls', Polls).attach('tasks', Tasks, { path: taskFolder });
        await bot.tasks.init();
        await using _tasks = { [Symbol.asyncDispose]: () => bot.tasks.dispose() };
        bot.tasks.ready();

        await vi.advanceTimersByTimeAsync(SECOND_MS);

        expect(host.runs.map((run) => run.task)).toEqual(expect.arrayContaining(['Tick', 'polls-close']));
        expect(bot.polls.closed).toBe(1);
    });

    it('triggers a contributed task by its class', async () => {
        const host = new TestHost(new FakeDriver());
        const bot = host.attach('polls', Polls).attach('tasks', Tasks, { path: taskFolder });
        await bot.tasks.init();
        await using _tasks = { [Symbol.asyncDispose]: () => bot.tasks.dispose() };

        await bot.tasks.trigger(ClosePolls);

        expect(host.runs).toEqual([{ task: 'polls-close', trigger: 'manual', data: undefined }]);
    });

    it('rejects a contributed task with a key that a folder task already has', async () => {
        const host = new TestHost(new FakeDriver());
        const bot = host.attach('clash', Clashing).attach('tasks', Tasks, { path: taskFolder });

        await expect(bot.tasks.init()).rejects.toMatchObject({ code: SeedcordErrorCode.CoreDuplicateName });
    });
});
