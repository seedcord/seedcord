import { env } from 'node:process';

import { afterAll, expect, test } from 'vitest';

import { bitsOf } from '#src/discord/permissions';

import { fakeServer, realServer } from './api';
import { permissionFlows } from './permissionFlows';
import { runFlow } from './runFlow';

// no Administrator because Discord would then skip every check in these flows
const MANAGER = bitsOf([
    'CreatePublicThreads',
    'ManageChannels',
    'ManageRoles',
    'ManageWebhooks',
    'ReadMessageHistory',
    'SendMessages',
    'SendMessagesInThreads',
    'SendPolls',
    'ViewChannel'
]);

const { RECORD_DISCORD, DISCORD_BOT_TOKEN = '', PARITY_MANAGER_GUILD = '' } = env;
const server = RECORD_DISCORD === '1' ? realServer(PARITY_MANAGER_GUILD, DISCORD_BOT_TOKEN) : fakeServer(MANAGER);

afterAll(() => server.cleanUp());

test.for(Object.entries(permissionFlows))('%s', async ([, run]) => {
    expect(await runFlow(server, [server.guild], (step) => run(step, server.guild))).toMatchSnapshot();
});
