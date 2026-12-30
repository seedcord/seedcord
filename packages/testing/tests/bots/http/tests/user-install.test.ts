import { test } from '@seedcord/testing';
import { ApplicationIntegrationType, RESTJSONErrorCodes, Routes } from 'discord-api-types/v10';
import { expect } from 'vitest';

import { OpenAppeal } from '#components/AppealForm';

test('someone can use a command from their account in direct messages', async ({ discord }) => {
    const zed = discord.user('zed');

    const answer = await zed.slash('appeal');
    const form = await zed.click(answer, OpenAppeal);
    const receipt = await zed.submit(form, { reason: 'It was my brother' });

    expect(receipt.text).toContain('It was my brother');
});

test('the bot can message someone who installed it on their account', async ({ discord, core }) => {
    const zed = discord.user('zed');
    await core.rest.post(Routes.channelMessages(zed.dm.id), { body: { content: 'We read your appeal' } });
    expect(zed.dm.messages.at(-1)?.text).toBe('We read your appeal');
});

test('someone can use a command from their account in a server without the bot', async ({ discord, core }) => {
    const elsewhere = discord.guild('Elsewhere');
    await elsewhere.bot.leave();
    const zed = elsewhere.member('zed');
    await expect(zed.slash('appeal')).rejects.toThrow("discord.user('zed')");
    discord.user('zed');

    const answer = await zed.slash('appeal');
    const form = await zed.click(answer, OpenAppeal);

    expect(form.modal.title).toBe('Appeal');
    await core.rest.post(Routes.channelMessages(zed.dm.id), { body: { content: 'We read your appeal' } });
    expect(zed.dm.messages).toHaveLength(1);
    await expect(elsewhere.member('yan').slash('countdown')).rejects.toThrow("The bot isn't in Elsewhere");

    await expect(core.rest.get(Routes.channel(elsewhere.general.id))).rejects.toThrow('Missing Access');
    // the bot's error doesn't have the hint. expectError() prints it if the error doesn't match
    expect(() => discord.expectError('another error')).toThrow("The bot isn't in Elsewhere");
    discord.expectError(RESTJSONErrorCodes.MissingAccess);
});

test('a command for accounts is hidden from members who never installed it', async ({ guild, discord, core }) => {
    const integrationTypes = [ApplicationIntegrationType.UserInstall];
    const body = { name: 'mine', description: 'Shows your notes', integration_types: integrationTypes };
    await core.rest.post(Routes.applicationCommands(guild.bot.id), { body });
    // justified: codegen doesn't know a command that only this test deploys
    const route = 'mine' as 'appeal';

    await expect(guild.member('alice').slash(route)).rejects.toThrow("discord.user('alice')");
    // the bot's fallback handler answers this one
    const answer = await guild.member(discord.user('zed')).slash(route);
    expect(answer.text).toBe('This button is too old.');
});
