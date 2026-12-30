import { SeedcordErrorCode } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { ActionRowBuilder, Events } from 'discord.js';
import { expect } from 'vitest';

import { YesButton } from '../src/components/YesButton';

import type { ButtonBuilder } from 'discord.js';

test('a click without an answer is an error even if the bot edits an older reply', async ({ guild, discord, core }) => {
    const alice = guild.member('alice');
    core.bot.client.once(Events.InteractionCreate, (older) => {
        core.bot.client.once(Events.InteractionCreate, () => {
            if (older.isChatInputCommand()) void older.editReply('Done');
        });
    });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new YesButton().component);
    const panel = guild.general.message(guild.bot, { components: [row] });

    const older = await alice.slash('remind', { seconds: 3600 });
    await alice.click(panel, 'Yes');

    expect(older.text).toBe('Done');
    discord.expectError(SeedcordErrorCode.TestingReplyMissing);
});

test('a deferred reply is an error until the bot fills it in', async ({ guild, discord }) => {
    const reply = await guild.member('alice').slash('remind', { seconds: 60 });
    expect(discord.errors.map(({ message }) => message)).toEqual([
        expect.stringContaining('still shows it as thinking') as string
    ]);

    await discord.advance(60 * 1000);

    expect(reply.text).toBe('Time is up!');
    expect(discord.errors).toEqual([]);
});

test('a command for server installs is hidden from someone without a server in common', async ({ guild, discord }) => {
    const alice = guild.member('alice');
    await alice.in(alice.dm).slash('remind', { seconds: 0 });
    discord.expectError('still shows it as thinking');

    await expect(discord.user('stranger').slash('remind', { seconds: 0 })).rejects.toThrow('integration types');
});
