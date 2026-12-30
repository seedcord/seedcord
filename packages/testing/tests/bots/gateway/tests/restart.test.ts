import { test } from '@seedcord/testing';
import { expect } from 'vitest';

test("the bot doesn't answer a click on a prompt from before a restart", async ({ guild, discord }) => {
    guild.bot.grant('BanMembers');
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    const spammer = guild.member('spammer');
    const prompt = await mod.slash('ban', { target: spammer });

    await discord.restart();
    await mod.click(prompt, 'Confirm');

    discord.expectError("didn't send an answer after clicking");
    expect(spammer.inServer).toBe(true);
});

test("a restart stops the bot's timers and doesn't reset the clock", async ({ guild, discord }) => {
    const reply = await guild.member('alice').slash('remind', { seconds: 60 });
    await discord.advance(30 * 1000);
    const before = [Date.now(), performance.now()];

    await discord.restart();
    expect(Date.now()).toBeGreaterThanOrEqual(before[0] ?? 0);
    expect(performance.now()).toBeGreaterThanOrEqual(before[1] ?? 0);
    await discord.advance(60 * 1000);

    discord.expectError('still shows it as thinking');
    expect(() => reply.text).toThrow('thinking');
});

test('the bot loses a task that it only keeps in memory', async ({ guild, discord }) => {
    guild.bot.grant('BanMembers');
    const spammer = guild.member('spammer');
    await guild.member('mod', { permissions: ['BanMembers'] }).slash('tempban', { target: spammer });

    await discord.restart();
    await discord.advance(24 * 60 * 60 * 1000);

    expect(guild.bans).toEqual([spammer]);
});

test('the bot comes back to the servers that it is still in', async ({ guild, discord }) => {
    const other = discord.guild('Other', { id: '1100000000000000500' });
    await other.bot.leave();

    const core = await discord.restart();

    const { cache } = core.bot.client.guilds;
    expect(cache.has(guild.id)).toBe(true);
    expect(cache.has(other.id)).toBe(false);
});
