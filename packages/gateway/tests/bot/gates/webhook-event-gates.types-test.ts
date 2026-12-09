import { defineGate, Gated, WebhookEvents } from '@seedcord/core';
import { expectTypeOf } from 'vite-plus/test';

import { RegisterEvent } from '#bDecorators/Events';
import { EventHandler } from '#handlers/event';

import type { EventGateContext, WebhookEventGateContext } from '#src/bot/gates/Gate';
import type { GateContextBase } from '@seedcord/core';
import type { APIUser, Events, User } from 'discord.js';

const ReadsDjsUser = defineGate('ReadsDjsUser', (ctx: EventGateContext<Events.MessageCreate>) => {
    void ctx.user?.tag;
});

// Discord sends the raw user on a webhook event
const ReadsRawUser = defineGate('ReadsRawUser', (ctx: WebhookEventGateContext<'applicationAuthorized'>) => {
    void ctx.user?.global_name;
});

@Gated(ReadsRawUser)
@RegisterEvent([WebhookEvents.ApplicationAuthorized])
class Installs extends EventHandler<typeof WebhookEvents.ApplicationAuthorized> {
    public execute(): void {
        const [data, sentAt] = this.event;
        void [data.user.id, sentAt.getTime()];
    }
}

// @ts-expect-error a discord.js event gate would read a raw user as a discord.js User
@Gated(ReadsDjsUser)
@RegisterEvent([WebhookEvents.ApplicationAuthorized])
class WrongGate extends EventHandler<typeof WebhookEvents.ApplicationAuthorized> {
    public execute(): void {
        return undefined;
    }
}

@Gated(ReadsDjsUser)
@RegisterEvent(['messageCreate'])
class Messages extends EventHandler<Events.MessageCreate> {
    public execute(): void {
        return undefined;
    }
}

// a gate that reads only the base fields fits a handler for both kinds of events
const NeedsGuild = defineGate('NeedsGuild', (ctx: GateContextBase) => {
    void ctx.guildId;
});

@Gated(NeedsGuild)
@RegisterEvent([WebhookEvents.ApplicationAuthorized], ['guildCreate'])
class Mixed extends EventHandler<typeof WebhookEvents.ApplicationAuthorized | Events.GuildCreate> {
    public execute(): void {
        return undefined;
    }
}

// @ts-expect-error the gate would read the raw user on applicationAuthorized as a discord.js User
@Gated(ReadsDjsUser)
@RegisterEvent([WebhookEvents.ApplicationAuthorized], ['guildCreate'])
class MixedDjsGate extends EventHandler<typeof WebhookEvents.ApplicationAuthorized | Events.GuildCreate> {
    public execute(): void {
        return undefined;
    }
}

// @ts-expect-error the gate would read the discord.js User on guildCreate as a raw user
@Gated(ReadsRawUser)
@RegisterEvent([WebhookEvents.ApplicationAuthorized], ['guildCreate'])
class MixedRawGate extends EventHandler<typeof WebhookEvents.ApplicationAuthorized | Events.GuildCreate> {
    public execute(): void {
        return undefined;
    }
}

declare const djsCtx: EventGateContext;
declare const webhookCtx: WebhookEventGateContext;

// Vitest doesn't run this file. The type check tests it
function typeChecks(): void {
    expectTypeOf(djsCtx.user).toEqualTypeOf<User | null>();
    expectTypeOf(webhookCtx.user).toEqualTypeOf<APIUser | null>();
}

// no-unused-vars does not count a name used only in a type position
void [Installs, WrongGate, Messages, Mixed, MixedDjsGate, MixedRawGate, typeChecks];
