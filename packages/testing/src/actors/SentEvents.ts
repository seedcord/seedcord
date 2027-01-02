import { WEBHOOK_EVENT_TYPES } from '@seedcord/core/internal';
import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { ApplicationWebhookType, GatewayDispatchEvents, MessageFlags } from 'discord-api-types/v10';

import { setupProblem } from '#src/setupProblem';

import { TestChannel } from './TestChannel';
import { TestGuild } from './TestGuild';
import { TestMessage } from './TestMessage';
import { TestRole } from './TestRole';
import { TestUser } from './TestUser';

import type { TestSession } from '#src/session/TestSession';
import type { WebhookEventName, WebhookEventPayloads } from '@seedcord/core';
import type { GatewayDispatchPayload } from 'discord-api-types/v10';

// RESUMED doesn't have any data
export type GatewayEvents = {
    [Event in GatewayDispatchPayload as Event['d'] extends object ? `${Event['t']}` : never]: Event['d'];
};

const MICROSECOND_DIGITS = 3;
const TYPE_BY_NAME = new Map<string, string>(WEBHOOK_EVENT_TYPES);
const GATEWAY_EVENTS: ReadonlySet<string> = new Set(Object.values(GatewayDispatchEvents));

const TEST_OBJECTS = [TestChannel, TestGuild, TestMessage, TestRole, TestUser];

// alice also has an id and a name. without this check, the bot reads undefined for every other field
function requirePlain(data: object): void {
    JSON.stringify(data, (_key, value: unknown) => {
        if (!TEST_OBJECTS.some((TestObject) => value instanceof TestObject)) return value;
        // justified: an instance of a class is an object
        const { name } = (value as object).constructor;
        throw setupProblem(
            `This payload has a ${paint.bold(name)} in it. Pass Discord's own object there, like ${paint.bold('alice.account')} for a person or ${paint.bold('guild.data')} for a server.`
        );
    });
}

interface ChannelEvent {
    readonly channel_id?: string | null;
    readonly guild_id?: string | null;
    readonly flags?: number;
}

export class SentEvents {
    private webhookEvents = 0;

    constructor(private readonly session: TestSession) {}

    public async dispatch<Name extends keyof GatewayEvents>(event: Name, data: GatewayEvents[Name]): Promise<void> {
        const { session } = this;
        if (!GATEWAY_EVENTS.has(event)) {
            throw setupProblem(
                `Discord doesn't have the gateway event ${paint.sky(event)}. An event looks like ${paint.bold('GUILD_MEMBER_ADD')}.`
            );
        }
        if (!session.receivesEvents) {
            const reason = `Discord only sends gateway events to a bot on ${paint.bold('@seedcord/gateway')}.`;
            throw new SeedcordError(SeedcordErrorCode.TestingNotReceived, [event, reason]);
        }
        requirePlain(data);
        this.requireGuildId(data);
        session.world.entitlements.record(event, data);
        await session.event(event, data);
    }

    // without it, the bot gets a DM event or doesn't get the event at all
    private requireGuildId({ channel_id: id, guild_id: guildId, flags = 0 }: object & ChannelEvent): void {
        const channel = this.session.world.channels.get(id ?? '');
        if (guildId || channel?.guild_id === undefined) return;
        // Discord sends an ephemeral message without guild_id
        if ((flags & MessageFlags.Ephemeral) !== 0) return;
        throw setupProblem(
            `This payload is for ${paint.sky(`#${channel.name}`)}, which is in a server, but it doesn't have a ${paint.bold('guild_id')}. Add ${paint.bold('guild_id: guild.id')} to it. If Discord's docs list a ${paint.bold('member')} for this event, add that too, like ${paint.bold('member: alice.data')}.`
        );
    }

    public async sendToWebhook<Name extends WebhookEventName>(
        event: Name,
        data: WebhookEventPayloads[`${Name}`][0]
    ): Promise<void> {
        const type = TYPE_BY_NAME.get(event);
        if (type === undefined) {
            const known = Array.from(TYPE_BY_NAME.keys(), (name) => paint.bold(name)).join(', ');
            throw setupProblem(`seedcord doesn't have the webhook event ${paint.sky(event)}. It has ${known}.`);
        }
        const { session } = this;
        if (session.receivesEvents && GATEWAY_EVENTS.has(type)) {
            const reason = `Discord sends it to a gateway bot as a gateway event. Use ${paint.bold(`discord.dispatch('${type}', data)`)}.`;
            throw new SeedcordError(SeedcordErrorCode.TestingNotReceived, [`the webhook event ${event}`, reason]);
        }
        requirePlain(data);
        session.world.entitlements.record(type, data);
        // each event needs its own time because seedcord ignores an exact copy as a replay
        this.webhookEvents += 1;
        const microseconds = String(this.webhookEvents % 1000).padStart(MICROSECOND_DIGITS, '0');
        // Discord sends this time without a zone
        const timestamp = new Date().toISOString().replace('Z', microseconds);
        await session.webhookEvent(event, {
            version: 1,
            application_id: session.world.applicationId,
            type: ApplicationWebhookType.Event,
            event: { type, timestamp, data }
        });
    }
}
