import { paint } from '@seedcord/errors';
import { GatewayDispatchEvents as Event, GatewayIntentBits as Intent } from 'discord-api-types/v10';

import intents from '#src/discord/spec/intents.json' with { type: 'json' };

import { Refusal } from './Refusal';

import type { APIMessage } from 'discord-api-types/v10';

// intent bits by event. either bit of an entry is enough
const INTENTS: Readonly<Record<string, { guild: number; dm: number }>> = intents;
const NEEDS_NOTHING = { guild: 0, dm: 0 };

const MEMBER_UPDATE: string = Event.GuildMemberUpdate;
const THREAD_MEMBERS: string = Event.ThreadMembersUpdate;
const MESSAGE_EVENTS: ReadonlySet<string> = new Set([Event.MessageCreate, Event.MessageUpdate]);

interface EventData {
    readonly guild_id?: string;
    readonly user?: { readonly id: string };
    readonly added_members?: readonly { readonly user_id?: string }[];
    readonly removed_member_ids?: readonly string[];
}

// what Discord sends this bot. the privileged intents change what the bot can read over REST too
export class Intents {
    private bits = 0;

    constructor(private readonly botId: string) {}

    // replaces the old ones because a bot can restart with fewer
    public set(...intents: readonly Intent[]): void {
        this.bits = intents.reduce((bits, intent) => bits | intent, 0);
    }

    public has(intent: Intent): boolean {
        return (this.bits & intent) !== 0;
    }

    public requireMembers(): void {
        if (this.has(Intent.GuildMembers)) return;
        throw Refusal.missingAccess(
            `This needs the ${paint.bold('GuildMembers')} intent. Add it to your client's intents, or to ${paint.bold('privilegedIntents')} in ${paint.bold('seedcord()')} for a bot on ${paint.bold('@seedcord/http')}.`
        );
    }

    // the bot needs one of these to get the event. empty when it already has one
    public wantedFor(event: string): string[] {
        const { guild, dm } = INTENTS[event] ?? NEEDS_NOTHING;
        if (this.has(guild | dm)) return [];
        return Object.entries(Intent).flatMap(([name, bit]) =>
            typeof bit === 'number' && ((guild | dm) & bit) !== 0 ? [name] : []
        );
    }

    // what the bot gets for this event. undefined when Discord wouldn't send it
    public pass(event: string, data: object & EventData): object | undefined {
        const { guild, dm } = INTENTS[event] ?? NEEDS_NOTHING;
        const isDm = data.guild_id === undefined && dm !== 0;
        const needed = isDm ? dm : guild;
        // Discord always sends the bot's own member updates
        const isOwnMember = event === MEMBER_UPDATE && data.user?.id === this.botId;
        if (needed !== 0 && !this.has(needed) && !isOwnMember) return undefined;
        if (event === THREAD_MEMBERS && !this.has(Intent.GuildMembers) && !this.changesOwnThreads(data)) {
            return undefined;
        }
        // justified: these two events carry a message. a test can write one itself with discord.dispatch()
        return MESSAGE_EVENTS.has(event) && !isDm ? this.readable(data as APIMessage) : data;
    }

    private changesOwnThreads({ added_members: added = [], removed_member_ids: removed = [] }: EventData): boolean {
        return removed.includes(this.botId) || added.some(({ user_id: id }) => id === this.botId);
    }

    // a server message, without its content if Discord hides that from the bot
    public readable(message: APIMessage): APIMessage {
        const { author, mentions, webhook_id: webhookId } = message;
        const isOwn = author.id === this.botId || webhookId !== undefined;
        if (isOwn || this.has(Intent.MessageContent) || mentions.some(({ id }) => id === this.botId)) return message;
        const { poll: _, ...rest } = message;
        return { ...rest, content: '', embeds: [], attachments: [], components: [] };
    }
}
