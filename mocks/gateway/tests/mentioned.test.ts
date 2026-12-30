import { test } from '@seedcord/testing';
import { expect } from 'vitest';

test('greets someone who mentions the bot', async ({ guild }) => {
    const alice = guild.member('alice');

    await alice.send('hello everyone');
    expect(guild.general.messages).toHaveLength(1);

    await alice.send(`${guild.bot.mention} hello`);
    expect(guild.general.messages.at(-1)?.text).toBe('hey alice');
});
