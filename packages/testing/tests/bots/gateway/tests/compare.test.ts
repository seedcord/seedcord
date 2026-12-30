import { inspect } from 'node:util';

import { test } from '@seedcord/testing';
import { Routes } from 'discord.js';
import { describe, expect } from 'vitest';

describe('toEqual()', () => {
    test('fails for two different roles, members, channels, or messages', async ({ guild }) => {
        const alice = guild.member('alice');
        const bob = guild.member('bob');

        expect(guild.role('Admin')).not.toEqual(guild.role('News'));
        expect(alice).not.toEqual(bob);
        expect([alice]).not.toContainEqual(bob);
        expect(guild.channel('one')).not.toEqual(guild.channel('two'));
        expect(await alice.send('one')).not.toEqual(await alice.send('one'));
    });

    test('passes for the same member in another channel', ({ guild }) => {
        const alice = guild.member('alice');
        expect(alice.in(guild.channel('staff'))).toEqual(alice);
    });

    test('shows the name in a failed comparison', ({ guild }) => {
        const compare = (): void => expect([guild.role('Admin')]).toEqual([]);
        expect(compare).toThrow('Admin');
    });
});

test('the author of a message and a banned person are the same objects as the member', async ({ guild }) => {
    const alice = guild.member('alice');
    const { author } = await alice.send('hi');
    expect(author).toBe(alice);
    await author.send('from the author');
    expect(guild.general.messages.at(-1)?.text).toBe('from the author');

    await guild.owner.rest.put(Routes.guildBan(guild.id, alice.id), { body: {} });
    expect(guild.bans).toContain(alice);
    expect(author).toBe(alice);
});

test('console.log() shows what is in a message, a reply, or a role', async ({ guild }) => {
    const alice = guild.member('alice', { permissions: ['BanMembers'] });
    const sent = await alice.send('hello');
    expect(sent.author).toEqual(alice);
    const printed = inspect([sent, guild.role('Admin')]);
    expect(printed).toMatch(/TestMessage \{\s+author: .*name: 'alice'.*text: 'hello'.*TestRole \{ name: 'Admin'/s);

    const prompt = await alice.slash('ban', { target: guild.member('spammer') });
    expect(inspect(prompt)).toMatch(
        /TestReply \{\s+author: .*text: .*label: 'Confirm'.*ephemeral: true.*followUps: \[\]/s
    );
});

test('a deferred reply can be printed and compared once the bot fills it in', async ({ guild, discord }) => {
    const alice = guild.member('alice');
    const first = await alice.slash('remind', { seconds: 60 });
    const second = await alice.slash('remind', { seconds: 60 });
    expect(inspect(first)).toBe('TestReply { followUps: [] }');

    await discord.advance('1m');

    expect(inspect(first)).toContain("text: 'Time is up!'");
    expect(first).not.toEqual(second);
});
