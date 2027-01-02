import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import { EnterGiveaway } from '../src/components/EnterButton';

test('people can enter a giveaway while its handler waits', async ({ guild, discord }) => {
    await guild.member('mod').send('!giveaway');
    const [, giveaway] = guild.general.messages;
    if (!giveaway) throw new Error("the bot didn't start the giveaway");

    expect(giveaway.text).toBe('Win a melon! You have a minute.');
    const entering = ['alice', 'bob'].map((name) => guild.member(name).click(giveaway, EnterGiveaway));
    const replies = await Promise.all(entering);

    expect(replies.map(({ text }) => text)).toEqual(['You are in.', 'You are in.']);
    await discord.advance('1m');
    expect(guild.general.messages.at(-1)?.text).toBe('Entries: alice, bob');
});
