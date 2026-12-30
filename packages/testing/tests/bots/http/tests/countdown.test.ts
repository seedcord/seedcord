import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import { scheduler } from './scheduler';

test('a test can skip the wait of a bot that already started', async ({ guild, discord }) => {
    await discord.start();
    const running = guild.member('alice').slash('countdown');
    await discord.advance('10s');
    const reply = await running;
    expect(reply.text).toBe('Liftoff!');
});

test('someone else can act while a handler waits', async ({ guild, discord }) => {
    const running = guild.member('alice').slash('countdown');
    await discord.advance(5 * 1000);

    const answer = await guild.member('bob').slash('suggest', { idea: 'More frogs' });

    expect(answer.text).toContain('Ask an admin');
    await discord.advance(5 * 1000);
    const reply = await running;
    expect(reply.text).toBe('Liftoff!');
});

test('Workers cancels work 30 seconds after the response', async ({ guild, discord }) => {
    const running = guild.member('alice').slash('countdown', { seconds: 35 });
    await discord.advance('35s');
    await running;

    if (scheduler) discord.expectError('30 seconds after it answered');
    expect(discord.errors).toEqual([]);
});

test('a restart stops a handler that is still working', async ({ guild, discord }) => {
    const running = guild.member('alice').slash('countdown');
    await discord.restart();
    const reply = await running;
    await discord.advance(10 * 1000);

    discord.expectError('still shows it as thinking');
    expect(() => reply.text).toThrow('thinking');
});
