import { expect, test } from 'vitest';

import { FakeServer } from './fakeDiscord';

test("busy is true for a second request while the test's own routes hold the first one", async () => {
    const { discord, general } = new FakeServer();
    const gate = Promise.withResolvers<undefined>();
    const entered = Promise.withResolvers<undefined>();
    discord.addRoute('GET', '/channels/:channel', async (_request, next) => {
        entered.resolve(undefined);
        await gate.promise;
        return next();
    });
    discord.addRoute('GET', '/channels/:channel', (_request, next) => next());

    const slow = discord.fetch(`https://discord.com/api/v10/channels/${general}`);
    await entered.promise;
    expect(discord.busy).toBe(false);

    const other = discord.fetch('https://discord.com/api/v10/users/@me');
    expect(discord.busy).toBe(true);
    await other;
    expect(discord.busy).toBe(false);

    gate.resolve(undefined);
    await expect(slow).resolves.toMatchObject({ status: 200 });
});
