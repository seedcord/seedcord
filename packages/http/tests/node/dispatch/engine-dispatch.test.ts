import { CustomId, InteractionKind, Subscribe, Subscriber } from '@seedcord/core';
import { PublishDefault } from '@seedcord/core/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { ButtonHandler } from '#handlers/interaction/components/ButtonHandler';
import { InteractionHandler } from '#handlers/interaction/InteractionHandler';
import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { Plugin } from '#src/Plugin';
import { repliedText, restClients } from '#tests/helpers/restClients';
import { SharedTags } from '#tests/helpers/sharedTags';

import {
    capturingCtx,
    INTERACTIONS,
    noClasses,
    readyEngine,
    routedHandler,
    signedRequest,
    slashPayload
} from './harness';

import type { Repliables } from '#handlers/interactionTypes';
import type { Core } from '#interfaces/Core';

beforeEach(() => {
    restClients().length = 0;
});

describe('waitUntil and subscribers', () => {
    const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

    it('keeps the context pending until a subscriber that a handler published to finishes', async () => {
        const release = Promise.withResolvers<undefined>();
        let finished = false;
        @Subscribe(['unhandledInteractionError'])
        class Slow extends Subscriber<'unhandledInteractionError', Core> {
            public async execute(): Promise<void> {
                await release.promise;
                finished = true;
            }
        }
        class Ban extends SlashHandler<never> {
            public async execute(): Promise<void> {
                this.core.bus[PublishDefault]('unhandledInteractionError', {
                    error: new Error('boom'),
                    interactionId: this.event.id
                });
                await this.reply('done');
            }
        }
        const classes = routedHandler(InteractionKind.Slash, 'ban', Ban);
        using engine = await readyEngine({ ...classes, subscribers: [Slow] });
        const ctx = capturingCtx();
        let settled = false;

        await engine.handle(await signedRequest(engine.signer, slashPayload('ban')), ctx);
        const work = ctx.settled().then(() => {
            settled = true;
        });
        await tick();
        expect(settled).toBe(false);

        release.resolve(undefined);
        await work;
        expect(finished).toBe(true);
    });
});

describe('engine dispatch', () => {
    it('routes a signed slash request to its handler, whose reply hits the interaction callback', async () => {
        class Ban extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply('done');
            }
        }
        using engine = await readyEngine(routedHandler(InteractionKind.Slash, 'ban', Ban));
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        const response = await handle(await signedRequest(signer, slashPayload('ban')), ctx);
        await ctx.settled();

        expect(response.status).toBe(HttpStatus.Accepted);
        await expect(response.text()).resolves.toBe('');
        const first = restClients()[0];
        expect(first?.post).toHaveBeenCalledTimes(1);
        const [route, options] = first?.post.mock.calls[0] as [string, { body: { type: number } }];
        expect(route).toBe('/interactions/int-1/tok/callback');
        expect(options.body.type).toBe(4);
    });

    it("routes to a plugin's handler when the bot doesn't set an interactions folder", async () => {
        class Ban extends SlashHandler<never> {
            async execute(): Promise<void> {
                await this.reply('banned by the plugin');
            }
        }
        const { handlers } = routedHandler(InteractionKind.Slash, 'ban', Ban);
        class Moderation extends Plugin {
            public override readonly contributes = handlers;
        }
        using engine = await readyEngine(noClasses(), {
            interactions: { path: null },
            attach: (bot) => bot.attach('moderation', Moderation)
        });
        const ctx = capturingCtx();

        await engine.handle(await signedRequest(engine.signer, slashPayload('ban')), ctx);
        await ctx.settled();

        expect(repliedText()).toContain('banned by the plugin');
    });

    it('runs the handler and middleware of a plugin written against @seedcord/core', async () => {
        let tags: SharedTags | undefined;
        using engine = await readyEngine(noClasses(), {
            interactions: { path: null },
            attach: (bot) => {
                tags = bot.attach('tags', SharedTags).tags;
            }
        });
        const payload = {
            ...slashPayload('sharedtag'),
            data: { type: 1, name: 'sharedtag', options: [{ type: 3, name: 'name', value: 'hello' }] }
        };
        const ctx = capturingCtx();

        await engine.handle(await signedRequest(engine.signer, payload), ctx);
        await ctx.settled();

        expect(repliedText()).toContain('tester: hi there');
        expect(tags?.seen).toEqual(['sharedtag:u1']);
    });

    it('runs the autocomplete handler of a plugin written against @seedcord/core', async () => {
        using engine = await readyEngine(noClasses(), {
            interactions: { path: null },
            attach: (bot) => bot.attach('tags', SharedTags)
        });
        const payload = {
            ...slashPayload('sharedtag'),
            type: 4,
            data: { type: 1, name: 'sharedtag', options: [{ type: 3, name: 'name', value: 'he', focused: true }] }
        };
        const ctx = capturingCtx();

        await engine.handle(await signedRequest(engine.signer, payload), ctx);
        await ctx.settled();

        const [, options] = restClients()[0]?.post.mock.calls[0] as [
            string,
            { body: { data: { choices: unknown[] } } }
        ];
        expect(options.body.data.choices).toEqual([
            { name: 'hello', value: 'hello' },
            { name: 'help', value: 'help' }
        ]);
    });

    it('hands waitUntil the execute continuation and returns 202 before the handler finishes', async () => {
        const { promise: gate, resolve: releaseExecute } = Promise.withResolvers<null>();
        let executeFinished = false;
        class Slow extends SlashHandler<never> {
            async execute(): Promise<void> {
                await gate;
                await this.reply('late');
                executeFinished = true;
            }
        }
        using engine = await readyEngine(routedHandler(InteractionKind.Slash, 'slow', Slow));
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        const response = await handle(await signedRequest(signer, slashPayload('slow')), ctx);

        expect(response.status).toBe(HttpStatus.Accepted);
        expect(ctx.waitUntil).toHaveBeenCalled();
        expect(executeFinished).toBe(false);

        releaseExecute(null);
        await ctx.settled();
        expect(executeFinished).toBe(true);
        expect(restClients()[0]?.post).toHaveBeenCalledTimes(1);
    });

    it('threads the resolved route id into the handler dispatch context', async () => {
        let seenRouteId: string | undefined;
        class Track extends SlashHandler<never> {
            async execute(): Promise<void> {
                seenRouteId = this.dispatch.routeId;
                await this.reply('ok');
            }
        }
        using engine = await readyEngine(routedHandler(InteractionKind.Slash, 'track', Track));
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        await handle(await signedRequest(signer, slashPayload('track')), ctx);
        await ctx.settled();

        expect(seenRouteId).toBe('slash:track');
    });

    it('routes a signed button click by prefix to its component handler, whose update posts a type 7', async () => {
        class Approve extends ButtonHandler<never> {
            async execute(): Promise<void> {
                await this.update('approved');
            }
        }
        const approveId = new CustomId('approve').snowflake('userId');
        using engine = await readyEngine(routedHandler(InteractionKind.Button, 'approve', Approve));
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        const payload = {
            type: 3,
            id: 'int-1',
            application_id: 'app-1',
            token: 'tok',
            app_permissions: '0',
            user: { id: 'u1', username: 'tester' },
            data: { component_type: 2, custom_id: approveId.encode({ userId: '9' }) }
        };
        const response = await handle(await signedRequest(signer, payload), ctx);
        await ctx.settled();

        expect(response.status).toBe(HttpStatus.Accepted);
        const [route, options] = restClients()[0]?.post.mock.calls[0] as [string, { body: { type: number } }];
        expect(route).toBe('/interactions/int-1/tok/callback');
        expect(options.body.type).toBe(7);
    });

    it('dispatches an unmatched slash to the unhandled default, whose reply posts the card', async () => {
        using engine = await readyEngine(noClasses());
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        const response = await handle(await signedRequest(signer, slashPayload('ghost')), ctx);
        await ctx.settled();

        expect(response.status).toBe(HttpStatus.Accepted);
        const [route, options] = restClients()[0]?.post.mock.calls[0] as [
            string,
            { body: { type: number; data: { components: { content?: string }[] } } }
        ];
        expect(route).toBe('/interactions/int-1/tok/callback');
        expect(options.body.type).toBe(4);
        expect(options.body.data.components[0]?.content).toBe("This doesn't do anything right now.");
    });

    it('dispatches an unmatched slash to the configured unhandled class', async () => {
        class Unhandled extends InteractionHandler<Repliables> {
            async execute(): Promise<void> {
                await this.reply('nothing here yet');
            }
        }
        using engine = await readyEngine(noClasses(), { interactions: { ...INTERACTIONS, unhandled: Unhandled } });
        const { signer, handle } = engine;
        const ctx = capturingCtx();

        await handle(await signedRequest(signer, slashPayload('ghost')), ctx);
        await ctx.settled();

        const [, options] = restClients()[0]?.post.mock.calls[0] as [
            string,
            { body: { data: { components: { content?: string }[] } } }
        ];
        expect(options.body.data.components[0]?.content).toBe('nothing here yet');
    });

    it('answers an unmatched autocomplete through the unhandled default with empty choices', async () => {
        using engine = await readyEngine(noClasses());
        const { signer, handle } = engine;
        const payload = {
            type: 4,
            id: 'int-1',
            application_id: 'app-1',
            token: 'tok',
            user: { id: 'u-1', username: 'someone' },
            data: { type: 1, name: 'ghost', options: [{ type: 3, name: 'q', value: 'x', focused: true }] }
        };
        const ctx = capturingCtx();

        await handle(await signedRequest(signer, payload), ctx);
        await ctx.settled();

        const [, options] = restClients()[0]?.post.mock.calls[0] as [
            string,
            { body: { type: number; data: { choices: unknown[] } } }
        ];
        expect(options.body.type).toBe(8);
        expect(options.body.data.choices).toEqual([]);
    });
});
