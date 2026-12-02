import { interactionMiddleware, MiddlewareRegistry } from '@seedcord/core/internal';
import { MessageFlags } from 'discord-api-types/v10';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { UnhandledRepliable } from '#handlers/defaults/UnhandledRepliable';
import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { dispatchInteraction } from '#src/dispatch/dispatchInteraction';
import { testCore } from '#tests/helpers/core';
import { VALID_TOKEN } from '#tests/helpers/fixtures';
import { resolvedSlash } from '#tests/helpers/interactions';
import { restClients } from '#tests/helpers/restClients';

import type { HandlerSlots, InteractionMiddlewareConstructor } from '#handlers/constructors';
import type { HttpServerConfig } from '#interfaces/Config';
import type { InteractionKind } from '@seedcord/core';

const base: HttpServerConfig = {
    bot: { interactions: { path: 'handlers' }, commands: { path: null } },
    subscribers: { path: null }
};

function configWith(bot: Partial<HttpServerConfig['bot']>): HttpServerConfig {
    return { ...base, bot: { ...base.bot, ...bot } };
}

class Replying extends SlashHandler<never> {
    async execute(): Promise<void> {
        await this.reply('hi');
    }
}

class ReplyThenFollowUp extends SlashHandler<never> {
    async execute(): Promise<void> {
        await this.reply('hi');
        await this.followUp('again');
    }
}

class OwnMentions extends SlashHandler<never> {
    async execute(): Promise<void> {
        await this.reply({ components: [], allowedMentions: { users: ['42'] } });
    }
}

class Broken extends SlashHandler<never> {
    execute(): never {
        throw new Error('db exploded');
    }
}

interface PostedMessage {
    flags?: number;
    allowed_mentions?: unknown;
}

// a callback nests the message under data, and a follow-up posts it as the body
interface PostedBody extends PostedMessage {
    data?: PostedMessage;
}

async function postedMessages(
    config: HttpServerConfig,
    ctor: HandlerSlots[InteractionKind.Slash]
): Promise<PostedMessage[]> {
    const execute = await dispatchInteraction({
        resolved: resolvedSlash('hi', ctor),
        core: testCore(config, VALID_TOKEN),
        middlewares: new MiddlewareRegistry<InteractionMiddlewareConstructor>(interactionMiddleware)
    });
    await execute?.();
    const client = restClients().at(-1);
    if (!client) throw new Error('the dispatch built no REST client');
    // justified: the fake REST records each post as [route, options], and every post here has a body
    const calls = client.post.mock.calls as [string, { body: PostedBody }][];
    return calls.map(([, { body }]) => body.data ?? body);
}

async function ephemeralBits(config: HttpServerConfig, ctor: HandlerSlots[InteractionKind.Slash]): Promise<number[]> {
    const messages = await postedMessages(config, ctor);
    return messages.map((message) => (message.flags ?? 0) & MessageFlags.Ephemeral);
}

async function sentMentions(config: HttpServerConfig, ctor: HandlerSlots[InteractionKind.Slash]): Promise<unknown[]> {
    const messages = await postedMessages(config, ctor);
    return messages.map((message) => message.allowed_mentions);
}

beforeEach(() => {
    restClients().length = 0;
    Envapter.useSource(new PortableSource({}));
});

afterEach(() => {
    Envapter.useSource(new PortableSource({}));
});

describe('the interactions ephemeral default', () => {
    const publicReplies = configWith({ interactions: { path: 'handlers', ephemeral: false } });

    it('sends a public reply when the config sets it false', async () => {
        expect(await ephemeralBits(publicReplies, Replying)).toEqual([0]);
    });

    it('keeps the unhandled fallback reply ephemeral when the config sets it false', async () => {
        expect(await ephemeralBits(publicReplies, UnhandledRepliable)).toEqual([MessageFlags.Ephemeral]);
    });
});

describe('the bot-wide allowedMentions default', () => {
    it('sends the config value on replies without their own allowedMentions', async () => {
        const config = configWith({ allowedMentions: { parse: ['roles'], repliedUser: false } });

        expect(await sentMentions(config, ReplyThenFollowUp)).toEqual([
            { parse: ['roles'], replied_user: false },
            { parse: ['roles'], replied_user: false }
        ]);
    });

    it("lets a reply's own allowedMentions replace it whole", async () => {
        const config = configWith({ allowedMentions: { parse: ['roles'] } });

        expect(await sentMentions(config, OwnMentions)).toEqual([{ users: ['42'] }]);
    });

    it('sends the config value on the fault card', async () => {
        expect(await sentMentions(configWith({ allowedMentions: { parse: [] } }), Broken)).toEqual([{ parse: [] }]);
    });

    it("doesn't send allowed_mentions without a config value", async () => {
        const messages = await postedMessages(base, ReplyThenFollowUp);

        expect(messages).toHaveLength(2);
        for (const message of messages) expect(message).not.toHaveProperty('allowed_mentions');
    });
});
