import { Emojis } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { RESTJSONErrorCodes } from 'discord.js';
import { describe, expect, vi } from 'vitest';

import { Unban } from '../src/tasks/Unban';
import { Vars } from '../src/Vars';

describe('/ban', () => {
    test('bans a member after the moderator confirms', async ({ guild }) => {
        guild.bot.grant('BanMembers');
        const modLog = guild.channel('mod-log', { id: Vars.modLog });
        const mod = guild.member('mod', { permissions: ['BanMembers'] });
        const spammer = guild.member('spammer');

        const prompt = await mod.slash('ban', { target: spammer, reason: 'ads' });
        expect(prompt.text).toContain('Ban spammer?');
        expect(spammer.inServer).toBe(true);

        await mod.click(prompt, 'Confirm');

        expect(prompt.text).toContain('Banned spammer.');
        expect(spammer.inServer).toBe(false);
        expect(guild.bans).toEqual([spammer]);
        expect(guild.banReason(spammer)).toBe('ads');
        expect(modLog.messages.map(({ text }) => text)).toEqual([
            expect.stringMatching(/^<:banned:\d+> spammer: ads$/) as string
        ]);
    });

    test('can end with a prompt that nobody answered', async ({ guild }) => {
        const mod = guild.member('mod', { permissions: ['BanMembers'] });
        const prompt = await mod.slash('ban', { target: guild.member('spammer') });
        expect(prompt.text).toBe('Ban spammer?');
    });
});

describe('/tempban', () => {
    const HOUR_MS = 60 * 60 * 1000;

    test('unbans the member after a day', async ({ guild, discord }) => {
        guild.bot.grant('BanMembers');
        const mod = guild.member('mod', { permissions: ['BanMembers'] });
        await mod.slash('tempban', { target: guild.member('spammer') });

        await discord.advance(23 * HOUR_MS);
        expect(guild.bans).toHaveLength(1);

        await discord.advance(HOUR_MS);
        expect(guild.bans).toEqual([]);
    });

    test("answers with a Notice when the bot can't ban the member", async ({ guild }) => {
        guild.bot.grant('BanMembers');
        const mod = guild.member('mod', { permissions: ['BanMembers'] });
        const admin = guild.member('admin', { roles: [guild.role('Admin', { aboveBot: true })] });

        const answer = await mod.slash('tempban', { target: admin });

        expect(answer.text).toBe("I can't ban admin.");
        expect(answer.ephemeral).toBe(true);
        expect(admin.inServer).toBe(true);
    });

    test('reports an unban that Discord refuses', async ({ guild, discord }) => {
        guild.bot.grant('BanMembers');
        const mod = guild.member('mod', { permissions: ['BanMembers'] });
        await mod.slash('tempban', { target: guild.member('spammer') });
        guild.bot.revoke('BanMembers');

        await discord.advance(24 * HOUR_MS);

        discord.expectError(RESTJSONErrorCodes.MissingPermissions);
        expect(discord.errors).toEqual([]);
        expect(guild.bans).toHaveLength(1);
    });

    test('reports a scheduled unban that crashes', async ({ guild, discord }) => {
        using _broken = vi.spyOn(Unban.prototype, 'execute').mockRejectedValue(new TypeError('userId is undefined'));
        guild.bot.grant('BanMembers');
        const mod = guild.member('mod', { permissions: ['BanMembers'] });
        await mod.slash('tempban', { target: guild.member('spammer') });

        await discord.advance(24 * HOUR_MS);

        discord.expectError('userId is undefined');
    });
});

test('welcomes a new member', async ({ guild }) => {
    const alice = await guild.join('alice');
    expect(guild.general.messages.map(({ text }) => text)).toEqual([
        `Welcome ${alice.mention}! ${Emojis.Wave.toString()}`
    ]);
});

test('has the servers that its config lists', ({ guild, core }) => {
    expect([...core.bot.client.guilds.cache.keys()]).toEqual([Vars.homeServer, Vars.emojiServer]);
    expect(guild.id).toBe(Vars.homeServer);
    expect(Emojis.Wave.source.guild.id).toBe(Vars.emojiServer);
});

test('refuses an id that another server already has', ({ guild, discord }) => {
    expect(() => discord.guild('Copy', { id: guild.id })).toThrow('already has the id');
});
