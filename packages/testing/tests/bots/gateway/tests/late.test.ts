import { setTimeout as sleep } from 'node:timers/promises';

import { test } from '@seedcord/testing';
import { expect } from 'vitest';

// shorter than both waits below. the test times out if one of them runs in real time
const TIMEOUT_MS = 2000;

// a slow ban makes the reply late because TempBanHandler doesn't defer
test.for([
    { ms: 2500, isLate: false },
    { ms: 3500, isLate: true }
])('a handler that answers after $ms ms', { timeout: TIMEOUT_MS }, async ({ ms, isLate }, { guild, discord }) => {
    guild.bot.grant('BanMembers');
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    discord.route('PUT', '/guilds/:guild/bans/:user', async ({ next }) => {
        await sleep(ms);
        return next();
    });

    const running = mod.slash('tempban', { target: guild.member('spammer') });
    await discord.advance(ms);
    const reply = await running;

    if (isLate) discord.expectError('Discord only waits 3 seconds');
    else expect(reply.text).toBe('Banned for a day.');
    expect(discord.errors).toEqual([]);
});
