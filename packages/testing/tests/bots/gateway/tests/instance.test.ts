import { test } from '@seedcord/testing';
import { describe, expect } from 'vitest';

import * as botFile from '../src/bot';
import { Vars } from '../src/Vars';

describe.each(['one test', 'the next test'])('importing the bot file in %s', () => {
    test("gives that test's bot", ({ core }) => {
        expect(botFile.default).toBe(core);
        expect(botFile.seedcord).toBe(core);
    });
});

test('importing the bot file gives what it exports from another file', () => {
    expect(botFile.Vars).toBe(Vars);
});

test('start() starts the bot after the test has set up the server', async ({ guild, discord }) => {
    const log = guild.channel('log');
    const seen: boolean[] = [];
    botFile.default.bot.client.once('clientReady', ({ channels }) => void seen.push(channels.cache.has(log.id)));

    const core = await discord.start();

    expect(core).toBe(botFile.default);
    expect(seen).toEqual([true]);
});

test('start() waits for the work that the bot does when it comes online', async ({ guild, discord }) => {
    const status = guild.channel('status');
    await discord.start();
    expect(status.messages.map(({ text }) => text)).toEqual(['Online']);
});

test('advance() waits for work that a timer passes to waitUntil()', async ({ guild, discord }) => {
    const status = guild.channel('status');
    await discord.start();
    await discord.advance(2 * 60 * 60 * 1000);
    expect(status.messages.map(({ text }) => text)).toEqual(['Online', 'Still online', 'Still online']);
});

test('importing the bot file gives the new bot after a restart', async ({ core, discord }) => {
    const next = await discord.restart();
    expect(next).not.toBe(core);
    expect(botFile.default).toBe(next);
});
