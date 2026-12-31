import { env } from 'node:process';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { fakeServer, idOf, realServer } from './api';
import { flows } from './flows';
import { badCommands, badMessages, commandPath, forbidden, unknowns } from './refusals';
import { Summary } from './summary';

import type { Server } from './api';
import type { Step } from './flows';
import type { Call, Ids } from './refusals';

const ADMINISTRATOR = 1n << 3n;
// copied from the test bot's member in PARITY_LIMITED_GUILD
const LIMITED = 1_940_507_063_602_753n;

// the snapshots are real Discord's answers. RECORD_DISCORD=1 with these variables records them again
const { RECORD_DISCORD, DISCORD_BOT_TOKEN = '', PARITY_ADMIN_GUILD = '', PARITY_LIMITED_GUILD = '' } = env;
const isRecording = RECORD_DISCORD === '1';
const admin = isRecording ? realServer(PARITY_ADMIN_GUILD, DISCORD_BOT_TOKEN) : fakeServer(ADMINISTRATOR);
const limited = isRecording ? realServer(PARITY_LIMITED_GUILD, DISCORD_BOT_TOKEN) : fakeServer(LIMITED);

let adminIds: Ids;
let limitedIds: Ids;

// keep this in a hook. otherwise it'd create a channel even when vitest skips every test and never runs afterAll
beforeAll(async () => {
    const application = idOf(await admin.call('GET', '/applications/@me'));
    const { body: commands } = await admin.call('GET', commandPath({ application, guild: admin.guild }));
    // a PUT in the command flows deletes every command that the bot has in this server
    expect(commands, 'Pick a server where the bot has no commands. This run would delete them.').toEqual([]);
    adminIds = { application, guild: admin.guild, channel: await admin.openPrivateChannel() };
    limitedIds = { application, guild: limited.guild, channel: await firstTextChannel(limited) };
});

afterAll(() => admin.cleanUp());

describe('a message with null component fields', () => {
    const link = { type: 2, style: 5, custom_id: null, url: 'https://seedcord.org' };
    test.for([
        { name: 'a user select without defaults', components: [{ type: 5, custom_id: 'pick', default_values: null }] },
        {
            name: 'two link buttons without custom ids',
            components: [
                { ...link, label: 'Docs' },
                { ...link, label: 'Site' }
            ]
        }
    ])('$name', async ({ components }) => {
        const answer = await admin.call('POST', `/channels/${adminIds.channel}/messages`, {
            components: [{ type: 1, components }]
        });
        expect(answer.status).toBe(200);
    });
});

describe('a request that Discord refuses', () => {
    test.for([...badMessages, ...badCommands, ...Object.entries(unknowns)])('%s', async ([, toCall]) => {
        await compareRefusal(admin, toCall(adminIds));
    });
});

describe('without the permission', () => {
    test.for(Object.entries(forbidden))('%s', async ([, toCall]) => {
        await compareRefusal(limited, toCall(limitedIds));
    });
});

describe('a flow', () => {
    test.for(Object.entries(flows))('%s', async ([, run]) => {
        const summary = new Summary();
        summary.clean([adminIds.application, adminIds.guild, adminIds.channel]);
        const answers: Record<string, object>[] = [];
        const step: Step = async (method, path, body, file) => {
            const answer = await admin.call(method, path, body, file);
            answers.push({ [`${method} ${String(summary.clean(path))}`]: summary.answer(answer) });
            const [first] = [answer.body].flat();
            const hasId = answer.status < 300 && typeof first === 'object' && first !== null && 'id' in first;
            return hasId ? String(first.id) : '';
        };
        await run(step, adminIds);
        expect(answers).toMatchSnapshot();
    });
});

async function compareRefusal(server: Server, [method, path, body]: Call): Promise<void> {
    const answer = await server.call(method, path, body);
    const isAccepted = answer.status < 300;
    if (isAccepted && method === 'POST') await server.call('DELETE', `${path}/${idOf(answer)}`);
    expect(isAccepted ? { status: answer.status } : new Summary().refusal(answer)).toMatchSnapshot();
}

async function firstTextChannel(server: Server): Promise<string> {
    const { body } = await server.call('GET', `/guilds/${server.guild}/channels`);
    // justified: the route returns channel objects
    const channels = body as { id: string; type: number }[];
    return channels.find(({ type }) => type === 0)?.id ?? '';
}
