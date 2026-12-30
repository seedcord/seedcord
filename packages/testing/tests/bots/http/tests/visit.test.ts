import { test } from '@seedcord/testing';
import { describe, expect, vi } from 'vitest';

import exported from '../src/bot';
import { WebPages } from '../src/plugins/WebPages';

import type { TestUser } from '@seedcord/testing';

const sendForm = (user: TestUser, status: number): Promise<Response> =>
    user.visit(`/app/redirect?status=${String(status)}`, { method: 'POST', body: 'vote=up' });

describe('a page that redirects after a form', () => {
    test.for([301, 302, 303])('opens the next page with a GET after a %i', async (status, { guild }) => {
        const page = await sendForm(guild.member('alice'), status);
        expect(await page.json()).toMatchObject({ method: 'GET', body: '' });
    });

    test.for([307, 308])('sends the form again after a %i', async (status, { guild }) => {
        const page = await sendForm(guild.member('alice'), status);
        expect(await page.json()).toMatchObject({ method: 'POST', body: 'vote=up' });
    });

    test('only turns a PUT into a GET after a 303', async ({ guild }) => {
        const alice = guild.member('alice');
        const headers = { 'accept-language': 'de', 'content-type': 'text/plain' };
        const put = async (status: number): Promise<unknown> => {
            const init = { method: 'PUT', body: 'vote=up', headers };
            const page = await alice.visit(`/app/redirect?status=${String(status)}`, init);
            return page.json();
        };
        await expect(put(302)).resolves.toMatchObject({ method: 'PUT', body: 'vote=up', headers });

        const afterSeeOther = await put(303);
        expect(afterSeeOther).toMatchObject({ method: 'GET', headers: { 'accept-language': 'de' } });
        expect(afterSeeOther).not.toHaveProperty('headers.content-type');
    });

    test("shows where the browser ended up, and stops at the redirect with redirect: 'manual'", async ({ guild }) => {
        const alice = guild.member('alice');
        const page = await alice.visit('/app/redirect?status=302');
        expect(page.redirected).toBe(true);
        expect(new URL(page.url).pathname).toBe('/app/echo');

        const first = await alice.visit('/app/redirect?status=302', { redirect: 'manual' });
        expect(first.status).toBe(302);
        expect(first.headers.get('location')).toBe('/app/echo');
        expect(first.redirected).toBe(false);
    });

    test('stops at a Location header without a redirect status', async ({ guild }) => {
        const page = await guild.member('alice').visit('/app/redirect?status=201');
        expect(page.status).toBe(201);
    });
});

test('a page that crashes is an error', async ({ guild, discord }) => {
    await discord.start();
    using _broken = vi.spyOn(WebPages.prototype, 'fetch').mockRejectedValue(new TypeError('issue is undefined'));
    const page = await guild.member('alice').visit('/app/echo');
    expect(page.status).toBe(500);
    discord.expectError('issue is undefined');
});

test("a browser doesn't send a strict cookie when it comes back from Discord", async ({ guild, discord }) => {
    await discord.start();
    const alice = guild.member('alice');
    const landed = await alice.visit(exported.oauth.loginUrl({ returnTo: '/app/echo' }));
    expect(await landed.json()).toMatchObject({ cookies: 'lax=1' });

    const next = await alice.visit('/app/echo');
    expect(await next.json()).toMatchObject({ cookies: 'strict=1; lax=1' });
});
