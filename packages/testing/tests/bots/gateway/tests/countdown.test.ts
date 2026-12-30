import { test } from '@seedcord/testing';
import { expect } from 'vitest';

test('a test can look at the middle of a handler that waits', async ({ guild, discord }) => {
    const running = guild.member('alice').slash('countdown');
    const shown = (): string | undefined => guild.general.messages[0]?.text;

    await discord.advance(5 * 1000);
    expect(shown()).toBe('5');
    await discord.advance(5 * 1000);
    expect(shown()).toBe('Liftoff!');
    await running;
});

test('one jump can skip several waits with other work between them', async ({ guild, discord }) => {
    const running = guild.member('alice').slash('countdown');
    await discord.advance(10 * 1000);
    expect(guild.general.messages[0]?.text).toBe('Liftoff!');
    await running;
});

test('an action that fails during a jump rejects where the test awaits it', async ({ guild, discord }) => {
    const panel = guild.general.message(guild.bot, { content: 'no buttons here' });
    const clicking = guild.member('alice').click(panel, 'Confirm');
    await discord.advance(1000);
    await discord.advance(1000);
    await expect(clicking).rejects.toThrow('Confirm');
});

test('someone else can act while a handler waits', async ({ guild, discord }) => {
    const running = guild.member('alice').slash('countdown');
    await discord.advance(1000);

    await guild.member('bob').send('hurry up');

    expect(guild.general.messages.map(({ text }) => text)).toEqual(['10', 'hurry up']);
    await discord.advance(10 * 1000);
    await running;
});
