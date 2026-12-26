import { expect, it } from 'vite-plus/test';

import { pageText } from '#lib/pageTwin';

type Page = Parameters<typeof pageText>[0];

it('adds the page url to a section link', async () => {
    // safe because pageText uses only these fields
    const page = {
        url: '/commands',
        data: { title: 'Commands', getText: () => Promise.resolve('Set [`guilds`](#one-list) once.') }
    } as unknown as Page;

    const { body } = await pageText(page);

    expect(body).toBe('Set [`guilds`](https://seedcord.org/guide/commands/#one-list) once.');
});
