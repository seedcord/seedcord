import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import { UndoClose } from '../src/components/UndoRow';

// /close waits 10 seconds. with this limit, a test fails if an action waits for them in real time
const TIMEOUT_MS = 5000;

test('a user can click a button while its handler waits', { timeout: TIMEOUT_MS }, async ({ guild, discord }) => {
    guild.bot.grant('ManageChannels');
    const ticket = guild.channel('ticket');
    const mod = guild.member('mod').in(ticket);

    const answer = await mod.click(await mod.slash('close'), UndoClose);

    expect(answer.text).toBe('This channel stays open.');
    await discord.advance('10s');
    expect(ticket.deleted).toBe(false);
});

test('the handler finishes its work when nobody clicks', { timeout: TIMEOUT_MS }, async ({ guild, discord }) => {
    guild.bot.grant('ManageChannels');
    const ticket = guild.channel('ticket');

    const prompt = await guild.member('mod').in(ticket).slash('close');

    expect(prompt.components.map(({ label }) => label)).toEqual(['Undo']);
    expect(ticket.deleted).toBe(false);
    await discord.advance('10s');
    expect(ticket.deleted).toBe(true);
});

test('an error after the wait still fails the test', { timeout: TIMEOUT_MS }, async ({ guild, discord }) => {
    await guild.member('mod').slash('close');
    expect(discord.errors).toEqual([]);
    await discord.advance('10s');
    discord.expectError('ManageChannels');
});
