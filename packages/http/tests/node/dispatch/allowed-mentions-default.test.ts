import { interactionMiddleware, MiddlewareRegistry } from '@seedcord/core/internal';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { dispatchInteraction } from '#src/dispatch/dispatchInteraction';
import { testCore } from '#tests/helpers/core';
import { VALID_TOKEN } from '#tests/helpers/fixtures';
import { resolvedSlash } from '#tests/helpers/interactions';
import { restClients } from '#tests/helpers/restClients';

import type { HandlerSlots, InteractionMiddlewareConstructor } from '#handlers/constructors';
import type { HttpConfig } from '#interfaces/Config';
import type { InteractionKind } from '@seedcord/core';
import type { ReplyResponse } from '@seedcord/types';

type AllowedMentions = ReplyResponse['allowedMentions'];

function configWith(allowedMentions: AllowedMentions): HttpConfig {
    return {
        bot: {
            interactions: { path: 'handlers' },
            commands: { path: null },
            ...(allowedMentions && { allowedMentions })
        },
        subscribers: { path: null }
    };
}

class ReplyThenFollowUp extends SlashHandler<never> {
    async execute(): Promise<void> {
        await this.reply('<@&1> hi');
        await this.followUp('<@&1> again');
    }
}

class OwnMentions extends SlashHandler<never> {
    async execute(): Promise<void> {
        await this.reply({ components: [], allowedMentions: { users: ['42'] } });
    }
}

class Broken extends SlashHandler<never> {
    async execute(): Promise<void> {
        await Promise.resolve();
        throw new Error('db exploded');
    }
}

// a callback nests the message under data, and a follow-up posts it as the body
interface PostedBody {
    data?: { allowed_mentions?: unknown };
    allowed_mentions?: unknown;
}

async function sentMentions(config: HttpConfig, ctor: HandlerSlots[InteractionKind.Slash]): Promise<unknown[]> {
    const execute = await dispatchInteraction({
        resolved: resolvedSlash('hi', ctor),
        core: testCore(config, VALID_TOKEN),
        middlewares: new MiddlewareRegistry<InteractionMiddlewareConstructor>(interactionMiddleware)
    });
    await execute?.();
    // justified: the fake REST records each post as [route, options], and every post here has a body
    const calls = (restClients().at(-1)?.post.mock.calls ?? []) as [string, { body: PostedBody }][];
    return calls.map(([, { body }]) => body.data?.allowed_mentions ?? body.allowed_mentions);
}

beforeEach(() => {
    restClients().length = 0;
    Envapter.useSource(new PortableSource({}));
});

afterEach(() => {
    Envapter.useSource(new PortableSource({}));
});

describe('the bot-wide allowedMentions default', () => {
    it('sends the config value on replies without their own allowedMentions', async () => {
        const mentions = await sentMentions(configWith({ parse: ['roles'], repliedUser: false }), ReplyThenFollowUp);

        expect(mentions).toEqual([
            { parse: ['roles'], replied_user: false },
            { parse: ['roles'], replied_user: false }
        ]);
    });

    it("is replaced whole by a reply's own allowedMentions", async () => {
        expect(await sentMentions(configWith({ parse: ['roles'] }), OwnMentions)).toEqual([{ users: ['42'] }]);
    });

    it('sends the config value on the fault card', async () => {
        expect(await sentMentions(configWith({ parse: [] }), Broken)).toEqual([{ parse: [] }]);
    });

    it("doesn't send allowed_mentions without a config value", async () => {
        expect(await sentMentions(configWith(undefined), ReplyThenFollowUp)).toEqual([undefined, undefined]);
    });
});
