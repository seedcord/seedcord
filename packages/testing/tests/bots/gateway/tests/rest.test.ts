import { test } from '@seedcord/testing';
import { Events, Locale, RESTJSONErrorCodes, Routes } from 'discord.js';
import { describe, expect } from 'vitest';

test('an admin can change the server, and the bot gets the events', async ({ guild, core }) => {
    const heard: unknown[] = [];
    core.bot.client.on(Events.ChannelUpdate, (_before, after) => heard.push('name' in after && after.name));
    core.bot.client.on(Events.ChannelDelete, ({ id }) => heard.push(id));
    core.bot.client.on(Events.GuildRoleDelete, ({ id }) => heard.push(id));
    core.bot.client.on(Events.GuildUpdate, (_before, { preferredLocale }) => heard.push(preferredLocale));
    const admin = guild.member('admin', { permissions: ['Administrator'] });
    const logs = guild.channel('logs');
    const muted = guild.role('muted');
    const alice = guild.member('alice', { roles: [muted] });

    await admin.rest.patch(Routes.channel(logs.id), { body: { name: 'mod-logs' } });
    await admin.rest.delete(Routes.channel(logs.id));
    await admin.rest.delete(Routes.guildRole(guild.id, muted.id));
    await admin.rest.patch(Routes.guild(guild.id), { body: { preferred_locale: Locale.French } });

    expect(heard).toEqual(['mod-logs', logs.id, muted.id, 'fr']);
    expect(logs.deleted).toBe(true);
    expect(alice.roles).toEqual([]);
    expect(guild.data.preferred_locale).toBe('fr');
});

test('a mod can ban someone without the bot', async ({ guild, core }) => {
    const left: string[] = [];
    core.bot.client.on(Events.GuildMemberRemove, ({ id }) => left.push(id));
    const mod = guild.member('mod', { permissions: ['BanMembers'] });
    const spammer = guild.member('spammer');
    // this message puts them in discord.js's cache. it doesn't emit GuildMemberRemove for anyone else
    await spammer.send('free nitro');

    await mod.rest.put(Routes.guildBan(guild.id, spammer.id), { reason: 'spam' });

    expect(left).toEqual([spammer.id]);
    expect(guild.bans).toEqual([spammer]);
    expect(guild.banReason(spammer)).toBe('spam');
});

describe('Discord checks the permissions of the person', () => {
    test('and the error shows what they need', async ({ guild }) => {
        guild.bot.grant('Administrator');
        const alice = guild.member('alice');
        await expect(alice.rest.delete(Routes.channel(guild.general.id))).rejects.toMatchObject({
            code: RESTJSONErrorCodes.MissingPermissions,
            message: expect.stringContaining('alice needs ManageChannels') as string
        });
    });

    test('and the order of their roles', async ({ guild }) => {
        const helper = guild.role('helper', { permissions: ['BanMembers'], aboveBot: true });
        const mod = guild.member('mod', { roles: [helper] });
        const ban = (id: string): Promise<unknown> => mod.rest.put(Routes.guildBan(guild.id, id));

        await expect(ban(guild.owner.id)).rejects.toThrow('mod needs a role above');
        await ban(guild.bot.id);
        expect(guild.bot.inServer).toBe(false);
    });
});

test('starting a thread from a message makes that person its owner and links it to the message', async ({ guild }) => {
    const alice = guild.member('alice');
    const question = await alice.send('Is the bot down?');
    await alice.rest.post(Routes.threads(guild.general.id, question.id), { body: { name: 'help' } });

    const [thread] = guild.general.threads;
    expect(thread?.data.owner_id).toBe(alice.id);
    expect(question.data.thread).toMatchObject({ id: thread?.id, name: 'help' });
});

test('a reply has the message that it answers', async ({ guild }) => {
    const alice = guild.member('alice');
    const question = await alice.send('Is the bot down?');
    const answer = await guild.member('bob').send('Works for me', { replyTo: question });
    expect(answer.data.referenced_message).toMatchObject({ id: question.id, content: 'Is the bot down?' });
});

test("the bot needs its own permissions even when a person's request triggers its handler", async ({
    guild,
    core,
    discord
}) => {
    core.bot.client.on(Events.ChannelCreate, (channel) => void channel.delete().catch(() => undefined));
    const admin = guild.member('admin', { permissions: ['Administrator'] });

    await admin.rest.post(Routes.guildChannels(guild.id), { body: { name: 'new' } });

    expect(guild.channels.map(({ name }) => name)).toContain('new');
    expect(discord.expectError(RESTJSONErrorCodes.MissingPermissions).message).toContain('The bot needs');
});
