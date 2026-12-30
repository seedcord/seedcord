import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import exported from '../src/bot';

test("importing the bot file gives the test's bot", async ({ core, discord }) => {
    expect(Object.is(exported, core)).toBe(true);
    const next = await discord.restart();
    expect(Object.is(exported, next)).toBe(true);
});
