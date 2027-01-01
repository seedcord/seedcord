import { inspect } from 'node:util';

import { Emojis } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { Events, RESTJSONErrorCodes } from 'discord.js';
import { describe, expect, vi } from 'vitest';

import { PARTNER_SERVER } from '../src/commands/Poll';
import { Unban } from '../src/tasks/Unban';
import { Vars } from '../src/Vars';

import type { ButtonInteraction } from 'discord.js';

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

test('has the servers that its config and its commands list', ({ guild, core }) => {
    expect([...core.bot.client.guilds.cache.keys()]).toEqual([Vars.homeServer, Vars.emojiServer, PARTNER_SERVER]);
    expect(guild.id).toBe(Vars.homeServer);
    expect(Emojis.Wave.source.guild.id).toBe(Vars.emojiServer);
});

test('refuses an id that another server already has', ({ guild, discord }) => {
    expect(() => discord.guild('Copy', { id: guild.id })).toThrow('already has the id');
});

test("reading the reply of a click on a confirm throws an error with the prompt's followUps", async ({ guild }) => {
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    const prompt = await mod.slash('ban', { target: guild.member('spammer') });
    const click = await mod.click(prompt, 'Cancel');

    expect(prompt.deleted).toBe(true);
    expect(click.deleted).toBe(true);
    expect(() => click.text).toThrow('prompt.followUps');
    expect(() => click.followUps).toThrow('prompt.followUps');
    expect(() => inspect(click)).not.toThrow();
});

test('a click has the follow-up that the bot sent after it deleted the message', async ({ guild, discord, core }) => {
    let clicked: ButtonInteraction | undefined;
    core.bot.client.on(Events.InteractionCreate, (interaction) => {
        if (interaction.isButton()) clicked = interaction;
    });
    discord.route('DELETE', '/webhooks/:app/:token/messages/:message', async ({ next }) => {
        const answer = await next();
        await clicked?.followUp('Nobody was banned.');
        return answer;
    });
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    const prompt = await mod.slash('ban', { target: guild.member('spammer') });
    const click = await mod.click(prompt, 'Cancel');

    expect(prompt.deleted).toBe(true);
    expect(click.text).toBe('Nobody was banned.');
    expect(click.deleted).toBe(false);
    expect(click.followUps).toEqual([]);
});

test('shows every server that has the command in the error', async ({ guild, discord }) => {
    const alice = discord.guild('Third').member('alice');
    const running = alice.slash('poll', { question: 'Tea?' });
    await expect(running).rejects.toThrow(new RegExp(`${guild.id}.*${PARTNER_SERVER}`));
});

test('can use the server of a command after the bot started', async ({ core, discord }) => {
    const partner = discord.guild('Partner', { id: PARTNER_SERVER, permissions: ['BanMembers'] });
    const seen = core.bot.client.guilds.cache.get(PARTNER_SERVER);
    expect(seen?.name).toBe('Partner');
    expect(seen?.members.me?.permissions.has('BanMembers')).toBe(true);

    const poll = await partner.member('alice').slash('poll', { question: 'Tea?' });
    expect(partner.general.messages).toHaveLength(2);
    expect(poll.followUps).toHaveLength(1);
    expect(() => discord.guild('Copy', { id: PARTNER_SERVER })).toThrow('already has the id');
});
