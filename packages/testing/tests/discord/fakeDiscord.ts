import { GatewayIntentBits } from 'discord-api-types/v10';

import { Discord } from '#src/discord/Discord';
import { bitsOf } from '#src/discord/permissions';

import type { PermissionName } from '#src/discord/permissions';
import type { GuildState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { APIRole } from 'discord-api-types/v10';

const APPLICATION_ID = '1195232619718254663';
const PRIVILEGED = GatewayIntentBits.GuildMembers | GatewayIntentBits.MessageContent;

export function newDiscord(intents: number = PRIVILEGED): Discord {
    const discord = new Discord({
        applicationId: APPLICATION_ID,
        publicKey: '',
        clientSecret: '',
        onRefusal: () => undefined,
        onComponents: () => undefined,
        onGap: (error) => {
            throw error;
        }
    });
    discord.world.intents.set(intents);
    return discord;
}

interface BotAnswer {
    readonly status: number;
    readonly code: number | undefined;
    readonly id: string;
}

export class FakeServer {
    public readonly discord: Discord;
    public readonly world: World;
    public readonly guild: GuildState;
    public readonly general: string;

    constructor({ intents }: { readonly intents?: number } = {}) {
        this.discord = newDiscord(intents);
        this.world = this.discord.world;
        this.guild = this.world.addGuild('Test Server');
        this.general = this.world.channelsOf(this.guild)[0]?.id ?? '';
    }

    public grant(...permissions: PermissionName[]): void {
        this.botRole.permissions = String(BigInt(this.botRole.permissions) | bitsOf(permissions));
    }

    public revoke(...permissions: PermissionName[]): void {
        this.botRole.permissions = String(BigInt(this.botRole.permissions) & ~bitsOf(permissions));
    }

    public get botRole(): APIRole {
        return this.world.role(this.guild, this.guild.personalRoles.get(this.world.bot.id) ?? '');
    }

    public async call(method: string, path: string, body?: object): Promise<BotAnswer> {
        const response = await this.request(method, path, body);
        const text = await response.text();
        const answer = (text === '' ? {} : JSON.parse(text)) as { code?: number; id?: string };
        return { status: response.status, code: answer.code, id: answer.id ?? '' };
    }

    public async read(path: string): Promise<unknown> {
        const response = await this.request('GET', path);
        return response.json();
    }

    public async idsAt(path: string): Promise<string[]> {
        // justified: each caller passes the path of a list
        const items = (await this.read(path)) as { readonly id: string }[];
        return items.map(({ id }) => id);
    }

    private request(method: string, path: string, body?: object): Promise<Response> {
        return this.discord.fetch(`https://discord.com/api/v10${path}`, {
            method,
            ...(body && { body: JSON.stringify(body) })
        });
    }
}
