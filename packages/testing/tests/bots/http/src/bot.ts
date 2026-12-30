import { KeyvDriver, Seedcord } from '@seedcord/http';
import { OAuth } from '@seedcord/plugin-oauth';
import Keyv from 'keyv';

import { WebPages } from './plugins/WebPages';
import { Unhandled } from './Unhandled';

const Login = OAuth.with({
    scopes: ['guilds'],
    onLogin: ({ returnTo }) => {
        const response = new Response('You are logged in.');
        if (returnTo === undefined) return response;
        const headers = new Headers({ location: returnTo });
        headers.append('set-cookie', 'strict=1; Path=/; SameSite=Strict');
        headers.append('set-cookie', 'lax=1; Path=/; SameSite=Lax');
        return new Response(null, { status: 302, headers });
    }
});

export default new Seedcord({
    kv: new KeyvDriver(new Keyv()),
    bot: {
        interactions: { path: './handlers', unhandled: Unhandled },
        commands: { path: './commands' },
        events: { path: './events' }
    },
    server: { url: 'https://bot.example/app' }
})
    .attach('oauth', Login)
    .attach('pages', WebPages);
