import { setTimeout } from 'node:timers/promises';

// eslint-disable-next-line no-restricted-imports -- a test helper that the other tests in this package share
import { newDiscord } from '../fakeDiscord';

import type { FetchInit } from '#src/discord/ApiRequest';

const API = 'https://discord.com/api/v10';
const RETRY_LIMIT = 5;
const MS_PER_SECOND = 1000;
const CREATES_IN_SERVER = /^\/guilds\/\d+\/(channels|roles)$/;

export interface Answer {
    readonly status: number;
    readonly body: unknown;
}

type Fetch = (url: string, init: FetchInit) => Promise<Response>;

export class Server {
    private readonly created: string[] = [];

    constructor(
        public readonly guild: string,
        private readonly fetch: Fetch,
        private readonly authorization = ''
    ) {}

    public async call(method: string, path: string, body?: object, file?: File): Promise<Answer> {
        const isJson = body !== undefined && file === undefined;
        const response = await this.fetch(`${API}${path}`, {
            method,
            headers: { authorization: this.authorization, ...(isJson && { 'content-type': 'application/json' }) },
            ...(body && { body: file ? formWith(body, file) : JSON.stringify(body) })
        });
        const text = await response.text();
        const answer: Answer = { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
        if (method === 'POST' && response.ok && CREATES_IN_SERVER.test(path)) {
            this.created.push(path.endsWith('roles') ? `${path}/${idOf(answer)}` : `/channels/${idOf(answer)}`);
        }
        return answer;
    }

    public async openPrivateChannel(): Promise<string> {
        const hidden = { id: this.guild, type: 0, deny: String(1 << 10) };
        return idOf(
            await this.call('POST', `/guilds/${this.guild}/channels`, {
                name: 'testing-parity',
                permission_overwrites: [hidden]
            })
        );
    }

    public async cleanUp(): Promise<void> {
        // newest first because the bot can need a role to see a channel
        for (const path of this.created.toReversed()) await this.call('DELETE', path);
    }
}

function formWith(body: object, file: File): FormData {
    const form = new FormData();
    form.set('payload_json', JSON.stringify(body));
    form.set('files[0]', file);
    return form;
}

export function idOf({ status, body }: Answer): string {
    if (typeof body === 'object' && body && 'id' in body) return String(body.id);
    throw new Error(`Discord answered ${String(status)} without an id: ${JSON.stringify(body)}`);
}

export function fakeServer(everyonePermissions: bigint): Server {
    const discord = newDiscord();
    const guild = discord.world.addGuild('Test Server');
    discord.world.role(guild, guild.id).permissions = String(everyonePermissions);
    return new Server(guild.id, (url, init) => discord.fetch(url, init));
}

export function realServer(guild: string, token: string): Server {
    return new Server(guild, waitForLimits, `Bot ${token}`);
}

const waitForLimits: Fetch = async (url, init) => {
    for (let attempt = 0; attempt < RETRY_LIMIT; attempt++) {
        // justified: Server passes only a string or a form as the body, and plain headers
        const response = await fetch(url, init as RequestInit);
        if (response.status !== 429) return response;
        const seconds = Number(response.headers.get('retry-after') ?? 1);
        await setTimeout(seconds * MS_PER_SECOND);
    }
    throw new Error(`Discord kept rate limiting ${url}`);
};
