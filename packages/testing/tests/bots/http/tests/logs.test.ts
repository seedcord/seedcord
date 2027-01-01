import { test } from '@seedcord/testing';
import { expect, onTestFinished, vi } from 'vitest';

// has its own file because a bot on Workers only sets up its logger once per file
test("the bot's logs aren't printed", async ({ discord }) => {
    onTestFinished(() => void vi.restoreAllMocks());
    const printed = (['debug', 'log', 'info', 'warn', 'error'] as const).map((method) => vi.spyOn(console, method));
    await discord.start();
    expect(printed.flatMap(({ mock }) => mock.calls)).toEqual([]);
});
