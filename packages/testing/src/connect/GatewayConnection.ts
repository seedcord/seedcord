import { paint } from '@seedcord/errors';
import { GatewayDispatchEvents, GatewayIntentBits, GatewayOpcodes } from 'discord-api-types/v10';
import { Events } from 'discord.js';
import { pick } from 'es-toolkit/object/pick';

import { applicationPayload } from '#src/discord/application';
import { membersNamed } from '#src/discord/membersNamed';
import { guildCreatePayload, memberPayload } from '#src/discord/payloads';
import { setupProblem } from '#src/setupProblem';

import { InMemoryShard } from './InMemoryShard';

import type { Discord } from '#src/discord/Discord';
import type { Intents } from '#src/discord/Intents';
import type { GuildState, MemberState } from '#src/discord/state';
import type { Activity } from './Activity';
import type { Connection, WaitUntil } from './Connection';
import type { ShardEmitter, ShardLink } from './InMemoryShard';
import type { Signer } from './Signer';
import type { Seedcord } from '@seedcord/gateway';
import type { GatewayRequestGuildMembersData, GatewaySendPayload } from 'discord-api-types/v10';

const SHARD_ID = 0;
const PINS_UPDATE: string = GatewayDispatchEvents.ChannelPinsUpdate;
const NO_VOICE =
    "The bot tried to connect to a voice channel. The fake doesn't have voice connections. Use vi.mock() to replace the code that calls joinVoiceChannel().";
// the function's name in discord.js. it stops a collector when someone deletes its message, and clicks work without it
const COLLECTOR_DELETE_LISTENER = 'bound _handleMessageDeletion';
const NO_MEMBER_LIST = `The bot asked for a server's whole member list, and Discord doesn't send that without the ${paint.bold('GuildMembers')} intent. Add it to your client's intents.`;

interface GatewayConnectionOptions {
    readonly bot: Seedcord;
    readonly discord: Discord;
    readonly activity: Activity;
    readonly signer: Signer;
    onGap(error: Error): void;
}

interface ChannelEventData {
    readonly id?: string;
    readonly guild_id?: string;
    readonly channel_id?: string;
    readonly parent_id?: string | null;
    readonly removed_member_ids?: readonly string[];
}

// plugs into discord.js where its websocket would be
export class GatewayConnection implements Connection {
    public readonly receivesEvents = true;
    private readonly intents: Intents;
    // events that the bot misses because of its intents. one error for each is enough
    private readonly unheard = new Set<string>();
    private readonly stopListening: () => void;
    private manager: ShardEmitter | undefined;
    private sequence = 0;

    constructor(private readonly options: GatewayConnectionOptions) {
        const { bot, discord } = options;
        const { client } = bot.bot;
        this.intents = discord.world.intents;
        this.intents.set(client.options.intents.bitfield);
        const link: ShardLink = {
            open: (manager) => this.open(manager),
            close: () => void (this.manager = undefined),
            receive: (payload) => this.receive(payload)
        };
        client.options.ws = { ...client.options.ws, buildStrategy: (manager) => new InMemoryShard(manager, link) };
        this.stopListening = discord.world.onEvent((event, data) => this.event(event, data));
    }

    public async start(): Promise<void> {
        const { bot, activity } = this.options;
        await bot.start();
        // keep this after start() because the listeners that seedcord and its plugins add there never wait for a user
        activity.watchListeners(bot.bot.client);
    }

    public interaction(payload: object): void {
        // skips event() because Discord also sends an interaction from a server without the bot in it
        this.dispatch(GatewayDispatchEvents.InteractionCreate, structuredClone(payload));
    }

    public event(name: string, data: object & ChannelEventData): void {
        if (this.isHidden(name, data)) return;
        const passed = this.intents.pass(name, data);
        // discord.js keeps parts of a payload, and the fake keeps changing its own copy
        if (passed) this.dispatch(name, structuredClone(passed));
        else this.checkIntents(name);
    }

    // Discord doesn't report this one. the bot's handler just never runs
    private checkIntents(name: string): void {
        const wanted = this.intents.wantedFor(name);
        if (wanted.length === 0 || this.unheard.has(name)) return;
        // discord.js uses the same keys as discord-api-types, like GuildRoleCreate for roleCreate
        const [key] = Object.entries<string>(GatewayDispatchEvents).find(([, value]) => value === name) ?? [];
        const event = new Map<string | undefined, Events>(Object.entries(Events)).get(key);
        // a few events have another key in discord.js, like MessageDeleteBulk
        if (event === undefined) return;
        const listeners = this.options.bot.bot.client.listeners(event);
        if (listeners.every(({ name: listener }) => listener === COLLECTOR_DELETE_LISTENER)) return;
        this.unheard.add(name);
        const problem = `The bot has a handler for ${paint.sky(event)}, and Discord doesn't send it that event without the ${wanted.map((intent) => paint.bold(intent)).join(' or ')} intent. Add it to your client's intents.`;
        this.options.onGap(setupProblem(problem));
    }

    // Discord only sends events about messages and threads for a channel that the bot can see
    private isHidden(name: string, data: ChannelEventData): boolean {
        const { world } = this.options.discord;
        const guild = world.guilds.get(data.guild_id ?? '');
        if (guild && !guild.members.has(world.bot.id)) return true;
        const isAboutThread = name.startsWith('THREAD_');
        const isAboutMessages = name.startsWith('MESSAGE_') || name === PINS_UPDATE;
        if (!isAboutThread && !isAboutMessages) return false;
        // the bot can't see a private thread anymore when it gets the event for its own removal
        if (data.removed_member_ids?.includes(world.bot.id)) return false;
        const id = isAboutThread ? data.id : data.channel_id;
        const channel = world.channels.get(id ?? '') ?? world.channels.get(data.parent_id ?? '');
        return channel !== undefined && !world.canSee(channel, world.bot.id);
    }

    public webhookEvent(payload: object, waitUntil: WaitUntil): Promise<void> {
        return this.options.signer.post(this.options.bot, 'a webhook event', payload, waitUntil);
    }

    public request(request: Request): Promise<Response> {
        return this.options.bot.fetch(request);
    }

    public async stop(): Promise<void> {
        this.stopListening();
        await this.options.bot[Symbol.asyncDispose]();
    }

    private open(manager: ShardEmitter): void {
        this.manager = manager;
        const { world } = this.options.discord;
        const guilds = world.botGuilds();
        const ready = {
            v: 10,
            user: world.bot,
            session_id: 'seedcord-testing',
            resume_gateway_url: 'wss://gateway.discord.gg',
            shard: [SHARD_ID, 1],
            guilds: guilds.map(({ id }) => ({ id, unavailable: true })),
            application: pick(applicationPayload(world), ['id', 'flags'])
        };
        manager.emit('hello', { shardId: SHARD_ID });
        manager.emit('ready', { shardId: SHARD_ID, data: ready });
        this.dispatch(GatewayDispatchEvents.Ready, ready);
        for (const guild of guilds) this.event(GatewayDispatchEvents.GuildCreate, guildCreatePayload(world, guild));
    }

    private dispatch(event: string, data: object): void {
        this.sequence += 1;
        this.manager?.emit('dispatch', {
            shardId: SHARD_ID,
            data: { op: GatewayOpcodes.Dispatch, s: this.sequence, t: event, d: data }
        });
    }

    private receive({ op, d }: GatewaySendPayload): void {
        if (op === GatewayOpcodes.RequestGuildMembers) this.sendMembers(d);
        else if (op !== GatewayOpcodes.PresenceUpdate) {
            const problem = op === GatewayOpcodes.VoiceStateUpdate ? NO_VOICE : `The fake can't answer opcode ${op}.`;
            this.options.onGap(setupProblem(problem));
        }
    }

    private sendMembers(request: GatewayRequestGuildMembersData): void {
        const { world } = this.options.discord;
        const guild = world.guild(String(request.guild_id));
        const ids = 'user_ids' in request ? [request.user_ids].flat() : undefined;
        const query = 'query' in request ? request.query : '';
        const found = ids
            ? guild.members
                  .values()
                  .filter(({ user }) => ids.includes(user.id))
                  .toArray()
            : this.searchMembers(guild, query);
        const limited = 'limit' in request && request.limit > 0 ? found.slice(0, request.limit) : found;
        this.dispatch(GatewayDispatchEvents.GuildMembersChunk, {
            guild_id: guild.id,
            members: limited.map(memberPayload),
            chunk_index: 0,
            chunk_count: 1,
            not_found: ids?.filter((id) => !guild.members.has(id)) ?? [],
            ...(request.nonce !== undefined && { nonce: request.nonce })
        });
    }

    private searchMembers(guild: GuildState, query: string): MemberState[] {
        if (query !== '' || this.intents.has(GatewayIntentBits.GuildMembers)) return membersNamed(guild, query);
        this.options.onGap(setupProblem(NO_MEMBER_LIST));
        // return an empty list because fetch() in discord.js would wait for an answer until the test times out
        return [];
    }
}
