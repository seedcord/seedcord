import https from 'node:https';
import { text as readText } from 'node:stream/consumers';

import { SeedcordErrorCode } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { ApplicationCommandOptionType, Events, GatewayDispatchEvents, REST, Routes, WebhookClient } from 'discord.js';
import { describe, expect, test as outside } from 'vitest';

import type { GatewayDispatchPayload } from 'discord.js';
import type { IncomingMessage } from 'node:http';
import type { LookupFunction } from 'node:net';

const API = 'https://discord.com/api/v10';
// on Bun, the kit throws when something calls Discord through node:https
const ON_BUN = process.versions.bun !== undefined;

// a request that the kit misses fails here and doesn't reach the real Discord
const lookup: LookupFunction = (_host, _options, done) => {
    done(new Error('the kit missed this request'), '');
};

// axios, got, and image libraries all use this module
async function viaNodeHttps(url: string): Promise<string> {
    const { promise, resolve, reject } = Promise.withResolvers<IncomingMessage>();
    https.get(url, { lookup }, resolve).on('error', reject);
    return readText(await promise);
}

test('autocomplete() sends the type of an attached file', async ({ guild, core, discord }) => {
    const options = [
        { type: ApplicationCommandOptionType.Attachment, name: 'file', description: 'The file' },
        { type: ApplicationCommandOptionType.String, name: 'tag', description: 'Its tag', autocomplete: true }
    ];
    const body = { name: 'upload', description: 'Saves a file', options };
    await core.rest.post(Routes.applicationCommands(guild.bot.id), { body });
    const packets: GatewayDispatchPayload[] = [];
    core.bot.client.on(Events.Raw, (packet: GatewayDispatchPayload) => void packets.push(packet));

    // justified: the bot deploys this one in the test, and codegen doesn't have it
    const inputs = { file: new File(['hi'], 'notes.txt') } as never;
    await guild.member('alice').autocomplete('upload' as never, 'tag' as never, 'a', inputs);

    discord.expectError(SeedcordErrorCode.TestingHandlerMissing);
    const typed = packets.find(({ t }) => t === GatewayDispatchEvents.InteractionCreate);
    expect(JSON.stringify(typed)).toContain('"content_type":"text/plain; charset=utf-8"');
});

describe('a call to discord.com', () => {
    test("gets the fake's answer from the global fetch", async ({ guild }) => {
        const response = await fetch(`${API}/guilds/${guild.id}`);
        expect(await response.json()).toMatchObject({ name: 'Test Server' });
    });

    test("gets the fake's answer from a REST client that the bot made itself", async ({ guild }) => {
        const rest = new REST().setToken('someone-elses-token');
        expect(await rest.get(`/guilds/${guild.id}`)).toMatchObject({ name: 'Test Server' });
    });

    test('reaches the fake from a WebhookClient', async ({ guild }) => {
        guild.bot.grant('ManageWebhooks');
        const response = await fetch(`${API}/channels/${guild.general.id}/webhooks`, {
            // fetch() also accepts this in lowercase
            method: 'post',
            body: JSON.stringify({ name: 'logs' })
        });
        // justified: the fake answers with a webhook object
        const { url } = (await response.json()) as { url: string };

        await new WebhookClient({ url }).send({ content: 'hello', files: [Buffer.from('log')] });

        expect(guild.general.messages.map(({ text }) => text)).toEqual(['hello']);
        expect(guild.general.messages[0]?.data.attachments).toMatchObject([{ size: 3 }]);
    });

    test("lets the bot send someone's file again by its url", async ({ guild, core }) => {
        const picture = new File(['a'], 'cat.png');
        const { data } = await guild.member('alice').send('look', { files: [picture] });
        const channel = await core.bot.client.channels.fetch(guild.general.id);
        if (!channel?.isSendable()) throw new Error("the bot can't send messages there");

        await channel.send({ files: [data.attachments[0]?.url ?? ''] });

        expect(guild.general.messages.at(-1)?.data.attachments).toMatchObject([{ filename: 'cat.png', size: 1 }]);
    });

    test.skipIf(ON_BUN)("gets the fake's answer from node:https", async ({ guild, discord }) => {
        const { data } = await guild.member('alice').send('look', { files: [new File(['meow'], 'cat.txt')] });
        expect(await viaNodeHttps(data.attachments[0]?.url ?? '')).toBe('meow');
        await discord.advance('1h');
        expect(JSON.parse(await viaNodeHttps(`${API}/guilds/${guild.id}`))).toMatchObject({ name: 'Test Server' });
    });

    test('ends when the bot aborts it', async ({ discord }) => {
        const url = `${API}/users/@me`;
        await expect(fetch(url, { signal: AbortSignal.abort() })).rejects.toThrow('aborted');

        const stop = new AbortController();
        discord.route('GET', '/users/@me', () => {
            stop.abort(new Error('too slow'));
            return Promise.withResolvers().promise;
        });
        await expect(fetch(url, { signal: stop.signal })).rejects.toThrow('too slow');
    });

    outside.skipIf(ON_BUN)('throws outside a test that uses the bot', async () => {
        await expect(viaNodeHttps(`${API}/users/@me`)).rejects.toThrow('outside a test');
        await expect(fetch(`${API}/users/@me`)).rejects.toThrow('outside a test');
        await expect(new REST({ retries: 0 }).setToken('a').get('/users/@me')).rejects.toThrow('outside a test');
    });
});
