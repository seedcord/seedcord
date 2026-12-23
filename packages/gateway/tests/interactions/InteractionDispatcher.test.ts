/* eslint-disable max-lines -- one integration suite per dispatcher, splitting fragments the shared test env */

import { CustomId, InteractionKind } from '@seedcord/core';
import { storeInteractionRoute } from '@seedcord/core/internal';
import { shutdownOf } from '@seedcord/core/node/internal';
import { SeedcordErrorCode } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { describe, expect, beforeEach, afterEach, vi } from 'vite-plus/test';

import { botLoggerOf, interactionsOf } from '#bot/Bot';
import { CONFIRM_DEF } from '#bot/confirm/reserved';
import { InteractionHandler } from '#handlers/interaction/InteractionHandler';
import { SlashHandler } from '#handlers/interaction/SlashHandler';
import { Plugin } from '#src/Plugin';
import { Seedcord } from '#src/Seedcord';
import { SharedTags } from '#tests/utils/sharedTags';
import { seedcordPath } from '#tests/utils/source-path';
import { testConfig } from '#tests/utils/test-config';
import { it as base } from '#tests/utils/test-env';

import type { Repliables } from '#handlers/interactionTypes';
import type { SubscriptionData } from '@seedcord/core';
import type { InFlight } from '@seedcord/core/node/internal';

interface PrivateInteractionDispatcher {
    maps: Record<InteractionKind, Map<string, { ctor: unknown }>>;
    init(): Promise<void>;
    onHmr(event: unknown): Promise<void>;
    // unknown[] is enough since this is only ever spied on
    run(...args: unknown[]): Promise<void>;
    inFlight: InFlight;
    handleInteraction(interaction: unknown): Promise<void>;
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the type is the literal below
function fakeSlash(commandName: string) {
    return {
        reply: vi.fn().mockResolvedValue({ resource: { message: { id: 'fault-msg' } } }),
        deferReply: vi.fn().mockResolvedValue(undefined),
        editReply: vi.fn().mockResolvedValue({ id: 'fault-msg' }),
        followUp: vi.fn().mockResolvedValue(undefined),
        isAutocomplete: () => false,
        isChatInputCommand: () => true,
        isContextMenuCommand: () => false,
        isButton: () => false,
        isAnySelectMenu: () => false,
        isModalSubmit: () => false,
        commandName,
        options: { getSubcommand: () => null, getSubcommandGroup: () => null },
        user: { id: 'u1' },
        guild: null,
        guildId: 'g1',
        channelId: 'c1',
        memberPermissions: null,
        appPermissions: { bitfield: 0n },
        id: 'i1',
        deferred: false,
        replied: false,
        ephemeral: null as boolean | null
    };
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the type is the literal below
function fakeAutocomplete(commandName: string) {
    return {
        respond: vi.fn().mockResolvedValue(undefined),
        isAutocomplete: () => true,
        isChatInputCommand: () => false,
        isContextMenuCommand: () => false,
        isButton: () => false,
        isAnySelectMenu: () => false,
        isModalSubmit: () => false,
        commandName,
        options: { getSubcommand: () => null, getSubcommandGroup: () => null },
        user: { id: 'u1' },
        guild: null,
        guildId: 'g1',
        channelId: 'c1',
        id: 'i1'
    };
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the type is the literal below
function fakeButton(customId: string) {
    return {
        ...fakeSlash('unused'),
        customId,
        componentType: 2,
        isChatInputCommand: () => false,
        isButton: () => true
    };
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the type is the literal below
function fakeMenuActionItem(customId: string) {
    return {
        ...fakeSlash('unused'),
        customId,
        componentType: 26,
        isChatInputCommand: () => false,
        isMenuActionItem: () => true
    };
}

// justified: the route maps are private on the dispatcher
function controllerOf(instance: Seedcord): PrivateInteractionDispatcher {
    return interactionsOf(instance.bot) as unknown as PrivateInteractionDispatcher;
}

type Fire = (interaction: unknown) => void;

async function listenerOf(controller: PrivateInteractionDispatcher, seedcord: Seedcord): Promise<Fire> {
    const onSpy = vi.spyOn(seedcord.bot.client, 'on');
    await controller.init();
    controller.inFlight.open();
    const fire = onSpy.mock.calls.find(([event]) => event === 'interactionCreate')?.[1];
    if (!fire) throw new Error('init() put no interactionCreate listener on the client');
    // justified: discord.js types this listener against its own Interaction class
    return fire as Fire;
}

interface ClientHarness {
    seedcord: Seedcord;
    controller: PrivateInteractionDispatcher;
    fire: Fire;
}

type BootWith = (
    source: string,
    middleware?: string
) => Promise<{ seedcord: Seedcord; controller: PrivateInteractionDispatcher }>;

type DispatchedFor = (
    source: string,
    commandName: string,
    middleware?: string
) => Promise<SubscriptionData<'interactionDispatched'>[]>;

const it = base.extend<{ client: ClientHarness; bootWith: BootWith; dispatchedFor: DispatchedFor }>({
    client: async ({ testEnv, seedcordWith }, use) => {
        await testEnv.createDir('interactions');
        const seedcord = seedcordWith(testConfig({ interactions: testEnv.resolvePath('interactions') }));
        const controller = controllerOf(seedcord);
        await use({ seedcord, controller, fire: await listenerOf(controller, seedcord) });
    },
    bootWith: async ({ testEnv, seedcordWith }, use) => {
        await use(async (source, middleware) => {
            await testEnv.createFile('interactions/Route.ts', source);
            if (middleware) await testEnv.createFile('middlewares/Mw.ts', middleware);
            const seedcord = seedcordWith(
                testConfig({
                    interactions: testEnv.resolvePath('interactions'),
                    ownerIds: ['nobody'],
                    ...(middleware && { interactionMiddlewares: testEnv.resolvePath('middlewares') })
                })
            );
            const controller = controllerOf(seedcord);
            await controller.init();
            return { seedcord, controller };
        });
    },
    dispatchedFor: async ({ bootWith }, use) => {
        await use(async (source, commandName, middleware) => {
            const { seedcord, controller } = await bootWith(source, middleware);

            const published: SubscriptionData<'interactionDispatched'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => published.push(payload));

            await controller.handleInteraction(fakeSlash(commandName));
            return published;
        });
    }
});

describe('InteractionDispatcher Integration', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should load interaction handlers from directory', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        await testEnv.createFile(
            `${interactionsDir}/Ping.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ping')
            export class PingHandler extends SlashHandler<'ping'> {
                public async execute() {
                    await this.event.reply('Pong!');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();

        expect(controller.maps[InteractionKind.Slash].has('ping')).toBe(true);
    });

    it('a throwing anyInteraction observer does not abort the dispatch', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        await testEnv.createFile(
            `${interactionsDir}/Ping.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ping')
            export class PingHandler extends SlashHandler<'ping'> {
                public async execute() {
                    await this.event.reply('Pong!');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });
        await using seedcord = new Seedcord(config);
        const fire = await listenerOf(controllerOf(seedcord), seedcord);

        seedcord.bus.on('anyInteraction', () => {
            throw new Error('observer boom');
        });

        expect(() => fire(fakeSlash('ping'))).not.toThrow();
    });

    it('throws when two handlers register the same interaction route, listing both', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        await testEnv.createFile(
            `${interactionsDir}/PingOne.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ping')
            export class PingOne extends SlashHandler<'ping'> {
                public async execute() {
                    await this.event.reply('one');
                }
            }
            `
        );
        await testEnv.createFile(
            `${interactionsDir}/PingTwo.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ping')
            export class PingTwo extends SlashHandler<'ping'> {
                public async execute() {
                    await this.event.reply('two');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);

        const error: unknown = await controller.init().then(
            () => null,
            (caught: unknown) => caught
        );
        expect(error).toMatchObject({ code: SeedcordErrorCode.CoreDuplicateName });
        const message = Error.isError(error) ? error.message : String(error);
        expect(message).toContain('slash:ping');
        expect(message).toContain('PingOne (');
        expect(message).toContain('PingOne.ts');
        expect(message).toContain('PingTwo (');
        expect(message).toContain('PingTwo.ts');
    });

    it('routes a thrown error from a handler through the boundary to a reply', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        await testEnv.createFile(
            `${interactionsDir}/Boom.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('boom')
            export class BoomHandler extends SlashHandler<'boom'> {
                public async execute() {
                    await Promise.resolve();
                    throw new Error('handler exploded');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();

        const interaction = fakeSlash('boom');
        const boundaryError = vi.spyOn(Logger.prototype, 'error');
        await controller.handleInteraction(interaction);

        expect(interaction.reply).toHaveBeenCalledTimes(1);
        expect(boundaryError).not.toHaveBeenCalledWith(
            expect.stringContaining('could not send a fault reply'),
            expect.anything()
        );
    });

    it("passes the handler's live sender to the boundary, so a defer-then-throw follows up through its ack state", async ({
        testEnv
    }) => {
        const interactionsDir = 'interactions';
        await testEnv.createFile(
            `${interactionsDir}/DeferBoom.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('deferboom')
            export class DeferBoomHandler extends SlashHandler<'deferboom'> {
                public async execute() {
                    await this.defer();
                    throw new Error('handler exploded after deferring');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();

        const interaction = fakeSlash('deferboom');
        const boundaryError = vi.spyOn(Logger.prototype, 'error');
        await controller.handleInteraction(interaction);

        // the boundary's live sender is deferred-reply and edits @original because the handler acked with a deferReply
        expect(interaction.deferReply).toHaveBeenCalledTimes(1);
        expect(interaction.editReply).toHaveBeenCalledTimes(1);
        expect(interaction.reply).not.toHaveBeenCalled();
        expect(boundaryError).not.toHaveBeenCalledWith(
            expect.stringContaining('could not send a fault reply'),
            expect.anything()
        );
    });

    it('dispatches UnhandledAutocomplete for an autocomplete without a registered handler, responding empty', async ({
        testEnv
    }) => {
        await testEnv.createDir('interactions');
        const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();

        const interaction = fakeAutocomplete('unregistered');
        await controller.handleInteraction(interaction);

        expect(interaction.respond).toHaveBeenCalledWith([]);
    });

    it('replies through the configured unhandled class for a button without a handler', async ({ testEnv }) => {
        class Unhandled extends InteractionHandler<Repliables> {
            async execute(): Promise<void> {
                await this.reply('nothing here yet');
            }
        }
        await testEnv.createDir('interactions');
        const config = testConfig({ interactions: testEnv.resolvePath('interactions'), unhandled: Unhandled });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();

        const interaction = fakeButton(new CustomId('ghost').encode({}));
        await controller.handleInteraction(interaction);

        expect(interaction.reply).toHaveBeenCalledWith(
            expect.objectContaining({ components: [expect.objectContaining({ content: 'nothing here yet' })] })
        );
    });

    it('routes a menu action item click to the class on its @MenuActionItemRoute', async ({ bootWith }) => {
        const { controller } = await bootWith(`
            import { CustomId, MenuActionItemHandler, MenuActionItemRoute } from '${seedcordPath}';

            const ArchiveId = new CustomId('archive').snowflake('threadId');

            @MenuActionItemRoute(ArchiveId)
            export class Archive extends MenuActionItemHandler<[typeof ArchiveId]> {
                public async execute() {
                    await this.event.reply(\`archived \${this.params.threadId}\`);
                }
            }
        `);

        const interaction = fakeMenuActionItem(
            new CustomId('archive').snowflake('threadId').encode({ threadId: '12' })
        );
        await controller.handleInteraction(interaction);

        expect(interaction.reply).toHaveBeenCalledWith('archived 12');
    });

    it('routes a registered autocomplete to the handler respond', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        await testEnv.createFile(
            `${interactionsDir}/SearchAutocomplete.ts`,
            `
            import { AutocompleteRoute, AutocompleteHandler } from '${seedcordPath}';

            @AutocompleteRoute('search')
            export class SearchAutocomplete extends AutocompleteHandler<'search'> {
                public async execute() {
                    await this.respond([{ name: 'apple', value: 'apple' }]);
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();

        const interaction = fakeAutocomplete('search');
        await controller.handleInteraction(interaction);

        expect(interaction.respond).toHaveBeenCalledWith([{ name: 'apple', value: 'apple' }]);
    });

    // the choices callback reports through its own path. it bypasses the reply surface
    it('publishes responseAttempted for an autocomplete choices response', async ({ testEnv }) => {
        await testEnv.createFile(
            'interactions/SearchAutocomplete.ts',
            `
            import { AutocompleteRoute, AutocompleteHandler } from '${seedcordPath}';

            @AutocompleteRoute('search')
            export class SearchAutocomplete extends AutocompleteHandler<'search'> {
                public async execute() {
                    await this.respond([{ name: 'apple', value: 'apple' }]);
                }
            }
            `
        );
        const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();

        const sent: SubscriptionData<'responseAttempted'>[] = [];
        seedcord.bus.on('responseAttempted', (payload) => sent.push(payload));

        await controller.handleInteraction(fakeAutocomplete('search'));

        expect(sent).toHaveLength(1);
        expect(sent[0]).toMatchObject({
            routeId: 'autocomplete:search',
            interactionId: 'i1',
            method: 'respond',
            outcome: 'sent',
            messageId: null
        });
    });

    it('skips a component interaction whose customId is owned by an ignoreCustomIds matcher', async ({ testEnv }) => {
        const ClickId = new CustomId('clickme');
        const config = testConfig({ interactions: testEnv.resolvePath('interactions'), ignoreCustomIds: [ClickId] });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        // justified: spy on the private routing entry to assert the ignore gate runs before it
        const processSpy = vi.spyOn(controller, 'run').mockResolvedValue(undefined);

        await controller.handleInteraction(fakeButton(ClickId.encode({})));
        expect(processSpy).not.toHaveBeenCalled();

        await controller.handleInteraction(fakeButton(new CustomId('other').encode({})));
        expect(processSpy).toHaveBeenCalledTimes(1);
    });

    it('ignores the reserved confirm prefix so a confirm click never reaches the global router', async ({
        testEnv
    }) => {
        const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        const processSpy = vi.spyOn(controller, 'run').mockResolvedValue(undefined);

        await controller.handleInteraction(fakeButton(CONFIRM_DEF.encode({ choice: 'confirm' })));
        expect(processSpy).not.toHaveBeenCalled();

        await controller.handleInteraction(fakeButton(new CustomId('not-ignored').encode({})));
        expect(processSpy).toHaveBeenCalledTimes(1);
    });

    it('rolls back to the last-good handler when a reload fails', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        const filePath = await testEnv.createFile(
            `${interactionsDir}/Ping.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ping')
            export class PingHandler extends SlashHandler<'ping'> {
                public async execute() {
                    await this.event.reply('pong');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();
        expect(controller.maps[InteractionKind.Slash].has('ping')).toBe(true);

        // a broken edit, the reload import throws
        await testEnv.createFile(`${interactionsDir}/Ping.ts`, 'export const broken = {{{ not valid');
        await controller.onHmr({ file: filePath, type: 'update' });

        expect(controller.maps[InteractionKind.Slash].has('ping')).toBe(true);
    });

    it("ignores a middleware saved beside the handlers when the config doesn't have a middlewares folder", async ({
        testEnv
    }) => {
        await testEnv.createFile(
            'interactions/Ok.ts',
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ok')
            export class OkHandler extends SlashHandler<'ok'> {
                public async execute() {
                    await this.send('done');
                }
            }
            `
        );
        const saved = await testEnv.createFile(
            'interactions/Audit.ts',
            `
            import { InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

            @RegisterInteractionMiddleware()
            export class Audit extends InteractionMiddleware {
                public async execute() {
                    await this.defer();
                }
            }
            `
        );
        await using seedcord = new Seedcord(testConfig({ interactions: testEnv.resolvePath('interactions') }));
        const controller = controllerOf(seedcord);
        await controller.init();

        await controller.onHmr({ file: saved, type: 'update' });

        const slash = fakeSlash('ok');
        await controller.handleInteraction(slash);
        expect(slash.deferReply).not.toHaveBeenCalled();
    });

    it('rebuilds the kind chains when a middleware reloads', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        const middlewaresDir = 'interaction-mw';
        await testEnv.createFile(
            `${interactionsDir}/Ok.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ok')
            export class OkHandler extends SlashHandler<'ok'> {
                public async execute() {
                    await this.send('done');
                }
            }
            `
        );

        // the chain doesn't change the dispatch because the first version skips slash
        const mwPath = await testEnv.createFile(
            `${middlewaresDir}/Audit.ts`,
            `
            import { InteractionKind, InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

            @RegisterInteractionMiddleware({ kinds: [InteractionKind.Button] })
            export class Audit extends InteractionMiddleware<InteractionKind.Button> {
                public async execute() {
                    await this.defer();
                }
            }
            `
        );

        await using seedcord = new Seedcord(
            testConfig({
                interactions: testEnv.resolvePath(interactionsDir),
                interactionMiddlewares: testEnv.resolvePath(middlewaresDir)
            })
        );
        const controller = controllerOf(seedcord);
        await controller.init();

        const before = fakeSlash('ok');
        await controller.handleInteraction(before);
        expect(before.deferReply).not.toHaveBeenCalled();

        // the reload has to reach the slash chain since the same class widens to a catchall
        await testEnv.createFile(
            `${middlewaresDir}/Audit.ts`,
            `
            import { InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

            @RegisterInteractionMiddleware()
            export class Audit extends InteractionMiddleware {
                public async execute() {
                    await this.defer();
                }
            }
            `
        );
        await controller.onHmr({ file: mwPath, type: 'update' });

        const after = fakeSlash('ok');
        await controller.handleInteraction(after);
        expect(after.deferReply).toHaveBeenCalledTimes(1);
    });

    it('rolls back both handlers when a reload introduces a duplicate route in one file', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        const filePath = await testEnv.createFile(
            `${interactionsDir}/Pair.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('alpha')
            export class AlphaHandler extends SlashHandler<'alpha'> {
                public async execute() {
                    await this.event.reply('a');
                }
            }

            @SlashRoute('beta')
            export class BetaHandler extends SlashHandler<'beta'> {
                public async execute() {
                    await this.event.reply('b');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();
        expect(controller.maps[InteractionKind.Slash].has('alpha')).toBe(true);
        expect(controller.maps[InteractionKind.Slash].has('beta')).toBe(true);

        // the reload throws a duplicate-route mid-registration because a broken edit makes both handlers claim 'alpha'
        await testEnv.createFile(
            `${interactionsDir}/Pair.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('alpha')
            export class AlphaHandler extends SlashHandler<'alpha'> {
                public async execute() {
                    await this.event.reply('a');
                }
            }

            @SlashRoute('alpha')
            export class BetaHandler extends SlashHandler<'alpha'> {
                public async execute() {
                    await this.event.reply('a');
                }
            }
            `
        );

        // rollback has to clear the partial registration first, or restoring both old routes re-collides
        await expect(controller.onHmr({ file: filePath, type: 'update' })).resolves.toBeUndefined();
        expect(controller.maps[InteractionKind.Slash].has('alpha')).toBe(true);
        expect(controller.maps[InteractionKind.Slash].has('beta')).toBe(true);
    });

    it('rolls back when a multi-route handler reload collides on a later route owned by another file', async ({
        testEnv
    }) => {
        const interactionsDir = 'interactions';

        await testEnv.createFile(
            `${interactionsDir}/Keeper.ts`,
            `
            import { CustomId, ButtonHandler, ButtonRoute } from '${seedcordPath}';

            const Shared = new CustomId('shared');

            @ButtonRoute(Shared)
            export class KeeperButton extends ButtonHandler<[typeof Shared]> {
                public async execute() {
                    await this.event.reply('keeper');
                }
            }
            `
        );

        const multiPath = await testEnv.createFile(
            `${interactionsDir}/Multi.ts`,
            `
            import { CustomId, ButtonHandler, ButtonRoute } from '${seedcordPath}';

            const Own = new CustomId('own');

            @ButtonRoute(Own)
            export class MultiButton extends ButtonHandler<[typeof Own]> {
                public async execute() {
                    await this.event.reply('own');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();
        expect(controller.maps[InteractionKind.Button].has('own')).toBe(true);
        expect(controller.maps[InteractionKind.Button].has('shared')).toBe(true);
        const lastGood = controller.maps[InteractionKind.Button].get('own')?.ctor;

        // registration throws after setting 'own', orphaning it, because the edit claims a route Keeper registered
        await testEnv.createFile(
            `${interactionsDir}/Multi.ts`,
            `
            import { CustomId, ButtonHandler, ButtonRoute } from '${seedcordPath}';

            const Own = new CustomId('own');
            const Shared = new CustomId('shared');

            @ButtonRoute(Own, Shared)
            export class MultiButton extends ButtonHandler<[typeof Own, typeof Shared]> {
                public async execute() {
                    await this.event.reply('own');
                }
            }
            `
        );

        // rollback restores the last-good handler and must not re-collide on the orphaned route
        await expect(controller.onHmr({ file: multiPath, type: 'update' })).resolves.toBeUndefined();
        expect(controller.maps[InteractionKind.Button].get('own')?.ctor).toBe(lastGood);
        expect(controller.maps[InteractionKind.Button].has('shared')).toBe(true);
    });

    it('removes the failed unit when the event disables rollback', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        const filePath = await testEnv.createFile(
            `${interactionsDir}/Ping.ts`,
            `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('ping')
            export class PingHandler extends SlashHandler<'ping'> {
                public async execute() {
                    await this.event.reply('pong');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        const controller = controllerOf(seedcord);
        await controller.init();
        expect(controller.maps[InteractionKind.Slash].has('ping')).toBe(true);

        // a broken edit with rollback disabled
        await testEnv.createFile(`${interactionsDir}/Ping.ts`, 'export const broken = {{{ not valid');
        await controller.onHmr({ file: filePath, type: 'update', rollback: false });

        expect(controller.maps[InteractionKind.Slash].has('ping')).toBe(false);
    });

    it('should handle HMR updates for interaction handlers', async ({ testEnv }) => {
        const interactionsDir = 'interactions';
        const filePath = await testEnv.createFile(
            `${interactionsDir}/Button.ts`,
            `
            import { CustomId, ButtonHandler, ButtonRoute } from '${seedcordPath}';

            const ClickMe = new CustomId('click-me');

            @ButtonRoute(ClickMe)
            export class ClickButton extends ButtonHandler<[typeof ClickMe]> {
                public async execute() {
                    await this.event.reply('Clicked!');
                }
            }
            `
        );

        const config = testConfig({ interactions: testEnv.resolvePath(interactionsDir) });

        await using seedcord = new Seedcord(config);
        let controller = controllerOf(seedcord);
        await controller.init();

        expect(controller.maps[InteractionKind.Button].has('click-me')).toBe(true);

        await testEnv.createFile(
            `${interactionsDir}/Button.ts`,
            `
            import { CustomId, ButtonHandler, ButtonRoute } from '${seedcordPath}';

            const DontClickMe = new CustomId('dont-click-me');

            @ButtonRoute(DontClickMe)
            export class ClickButton extends ButtonHandler<[typeof DontClickMe]> {
                public async execute() {
                    await this.event.reply('Why did you click?');
                }
            }
            `
        );

        await controller.onHmr({
            file: filePath,
            type: 'update'
        });

        controller = controllerOf(seedcord);
        expect(controller.maps[InteractionKind.Button].has('click-me')).toBe(false);
        expect(controller.maps[InteractionKind.Button].has('dont-click-me')).toBe(true);
    });

    describe('gates', () => {
        it('runs a passing gate, then the handler executes', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Allowed.ts',
                `
                import { defineGate, Gated, SlashHandler, SlashRoute } from '${seedcordPath}';

                const Allow = defineGate('Allow', () => {});

                @Gated(Allow)
                @SlashRoute('allowed')
                export class AllowedHandler extends SlashHandler<'allowed'> {
                    public async execute() {
                        await this.event.reply('executed');
                    }
                }
                `
            );

            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const interaction = fakeSlash('allowed');
            await controller.handleInteraction(interaction);

            expect(interaction.reply).toHaveBeenCalledWith('executed');
        });

        it('warns on a gate check that crosses the slow-gate threshold', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Sluggish.ts',
                `
                import { defineGate, Gated, SlashHandler, SlashRoute } from '${seedcordPath}';

                const Sluggish = defineGate('Sluggish', () => {});

                @Gated(Sluggish)
                @SlashRoute('sluggish')
                export class SluggishHandler extends SlashHandler<'sluggish'> {
                    public async execute() {
                        await this.event.reply('executed');
                    }
                }
                `
            );

            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
            // any check's start-to-end pair crosses the 750ms threshold because each reading is monotonic +800ms
            let reading = 0;
            vi.spyOn(performance, 'now').mockImplementation(() => (reading += 800));

            const interaction = fakeSlash('sluggish');
            await controller.handleInteraction(interaction);

            expect(warn.mock.calls.some(([message]) => String(message).includes('Sluggish'))).toBe(true);
        });

        it('a refusing gate stops the handler before execute', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Refused.ts',
                `
                import { defineGate, Gated, Silence, SlashHandler, SlashRoute } from '${seedcordPath}';

                const Block = defineGate('Block', () => {
                    throw new Silence('blocked');
                });

                @Gated(Block)
                @SlashRoute('refused')
                export class RefusedHandler extends SlashHandler<'refused'> {
                    public async execute() {
                        await this.event.reply('executed');
                    }
                }
                `
            );

            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const interaction = fakeSlash('refused');
            await controller.handleInteraction(interaction);

            // execute never ran. the gate threw a Silence
            expect(interaction.reply).not.toHaveBeenCalled();
        });

        it('a real OwnerOnly catalog gate refuses a non-owner through the dispatcher', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Owner.ts',
                `
                import { Gated, OwnerOnly, SlashHandler, SlashRoute } from '${seedcordPath}';

                @Gated(OwnerOnly())
                @SlashRoute('owner')
                export class OwnerHandler extends SlashHandler<'owner'> {
                    public async execute() {
                        await this.event.reply('executed');
                    }
                }
                `
            );

            const config = testConfig({
                interactions: testEnv.resolvePath('interactions'),
                ownerIds: ['someone-else']
            });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const interaction = fakeSlash('owner');
            await controller.handleInteraction(interaction);

            // execute never replied 'executed' because the non-owner is refused, and the boundary rendered NotOwner
            expect(interaction.reply).not.toHaveBeenCalledWith('executed');
            expect(interaction.reply).toHaveBeenCalledTimes(1);
        });

        it('hands a gate the matched route and the dispatch context a middleware wrote to', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/GateReads.ts',
                `
                import { defineGate, Gated, SlashHandler, SlashRoute } from '${seedcordPath}';

                const ReadsDispatch = defineGate('ReadsDispatch', (ctx) => {
                    globalThis.gateSaw.push(ctx.dispatch.get('actor'), ctx.dispatch.declaredRoute);
                });

                @Gated(ReadsDispatch)
                @SlashRoute('gatereads')
                export class GateReadsHandler extends SlashHandler<'gatereads'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `
            );
            await testEnv.createFile(
                'interaction-mw/Tagger.ts',
                `
                import { InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

                @RegisterInteractionMiddleware()
                export class Tagger extends InteractionMiddleware {
                    public async execute() {
                        this.dispatch.set('actor', 'from-middleware');
                    }
                }
                `
            );

            (globalThis as { gateSaw?: unknown[] }).gateSaw = [];

            await using seedcord = new Seedcord(
                testConfig({
                    interactions: testEnv.resolvePath('interactions'),
                    interactionMiddlewares: testEnv.resolvePath('interaction-mw')
                })
            );
            const controller = controllerOf(seedcord);
            await controller.init();

            await controller.handleInteraction(fakeSlash('gatereads'));

            expect((globalThis as { gateSaw?: unknown[] }).gateSaw).toEqual(['from-middleware', 'slash:gatereads']);
        });

        it('a real OwnerOnly catalog gate passes a configured owner through the dispatcher', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Owner.ts',
                `
                import { Gated, OwnerOnly, SlashHandler, SlashRoute } from '${seedcordPath}';

                @Gated(OwnerOnly())
                @SlashRoute('owner')
                export class OwnerHandler extends SlashHandler<'owner'> {
                    public async execute() {
                        await this.event.reply('executed');
                    }
                }
                `
            );

            const config = testConfig({ interactions: testEnv.resolvePath('interactions'), ownerIds: ['u1'] });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const interaction = fakeSlash('owner');
            await controller.handleInteraction(interaction);

            expect(interaction.reply).toHaveBeenCalledWith('executed');
        });
    });

    describe('client-attached dispatch', () => {
        it('runs later unhandledInteractionError listeners after an earlier one throws', async ({ client }) => {
            const { seedcord, controller, fire } = client;
            vi.spyOn(controller, 'handleInteraction').mockRejectedValue(new Error('boom'));
            vi.spyOn(botLoggerOf(seedcord.bot), 'error').mockImplementation(() => undefined);

            let reached = false;
            seedcord.bus.on('unhandledInteractionError', () => {
                throw new Error('listener blew up');
            });
            seedcord.bus.on('unhandledInteractionError', () => {
                reached = true;
            });

            fire(fakeSlash('ping'));

            await vi.waitFor(() => {
                expect(reached).toBe(true);
            });
        });

        it('wraps a non-Error rejection at the root and publishes the interaction id', async ({ client }) => {
            const { seedcord, controller, fire } = client;
            vi.spyOn(controller, 'handleInteraction').mockRejectedValue('a bare string');
            vi.spyOn(botLoggerOf(seedcord.bot), 'error').mockImplementation(() => undefined);

            const seen: SubscriptionData<'unhandledInteractionError'>[] = [];
            seedcord.bus.on('unhandledInteractionError', (payload) => seen.push(payload));

            fire(fakeSlash('ping'));

            await vi.waitFor(() => {
                expect(seen).toHaveLength(1);
            });
            expect(seen[0]?.error.message).toBe('a bare string');
            expect(seen[0]?.interactionId).toBe('i1');
        });

        it('stops dispatching new interactions after stopAccepting, and drain resolves', async ({ client }) => {
            const { controller, fire } = client;
            const handleSpy = vi.spyOn(controller, 'handleInteraction').mockResolvedValue(undefined);

            fire(fakeSlash('ping'));
            expect(handleSpy).toHaveBeenCalledTimes(1);

            controller.inFlight.close();
            fire(fakeSlash('ping'));
            // no new dispatch started while it is draining
            expect(handleSpy).toHaveBeenCalledTimes(1);

            await expect(controller.inFlight.drain(50)).resolves.toBeUndefined();
        });

        it('drain waits for an in-flight run that settles inside the budget', async ({ client }) => {
            const { controller, fire } = client;

            let settled = false;
            vi.spyOn(controller, 'handleInteraction').mockImplementation(
                () =>
                    new Promise<void>((resolve) => {
                        setTimeout(() => {
                            settled = true;
                            resolve();
                        }, 20);
                    })
            );
            fire(fakeSlash('ping'));
            controller.inFlight.close();

            await controller.inFlight.drain(1000);
            expect(settled).toBe(true);
        });

        it('drain returns through the timer when an in-flight run never settles', async ({ client }) => {
            const { controller, fire } = client;

            vi.spyOn(controller, 'handleInteraction').mockReturnValue(new Promise<void>(() => undefined));
            fire(fakeSlash('ping'));
            controller.inFlight.close();

            await expect(controller.inFlight.drain(30)).resolves.toBeUndefined();
        });

        it('clears the drain timer when the in-flight set settles first', async ({ client }) => {
            const { controller, fire } = client;
            vi.spyOn(controller, 'handleInteraction').mockResolvedValue(undefined);
            fire(fakeSlash('ping'));
            controller.inFlight.close();

            vi.useFakeTimers();
            await controller.inFlight.drain(5000);
            expect(vi.getTimerCount()).toBe(0);
            vi.useRealTimers();
        });

        it('a full-budget drain completes the Drain phase without a task timeout', async ({ client }) => {
            const { seedcord, controller, fire } = client;

            // a run that outlives the drain budget forces the dispatcher timer to settle the race
            vi.spyOn(controller, 'handleInteraction').mockReturnValue(new Promise<void>(() => undefined));
            fire(fakeSlash('ping'));

            vi.useFakeTimers();
            const debugs = vi.spyOn(Logger.prototype, 'debug');
            const errors = vi.spyOn(Logger.prototype, 'error');
            const run = shutdownOf(seedcord).run(0, false);
            await vi.advanceTimersByTimeAsync(10_000);
            await run;
            vi.useRealTimers();

            const finished = debugs.mock.calls.some(
                ([msg]) => String(msg).includes('Drain') && String(msg).includes('completed successfully')
            );
            expect(finished).toBe(true);
            expect(errors.mock.calls.flat().map(String).join('\n')).not.toContain('Drain');
        });
    });

    describe('interactionDispatched', () => {
        it('reports a handled slash dispatch with its route and no fallback', async ({ dispatchedFor }) => {
            const published = await dispatchedFor(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('ok')
                export class OkHandler extends SlashHandler<'ok'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `,
                'ok'
            );

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({
                routeId: 'slash:ok',
                interactionId: 'i1',
                kind: 'slash',
                outcome: 'handled',
                fallback: false,
                userId: 'u1',
                guildId: 'g1'
            });
        });

        it('publishes interactionDispatching with the interaction id', async ({ bootWith }) => {
            const { seedcord, controller } = await bootWith(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('ok')
                export class OkHandler extends SlashHandler<'ok'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `
            );
            const starts: SubscriptionData<'interactionDispatching'>[] = [];
            seedcord.bus.on('interactionDispatching', (payload) => starts.push(payload));

            await controller.handleInteraction(fakeSlash('ok'));

            expect(starts[0]?.interactionId).toBe('i1');
        });

        it('reports a null guildId for a dispatch outside a guild', async ({ bootWith }) => {
            const { seedcord, controller } = await bootWith(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('ok')
                export class OkHandler extends SlashHandler<'ok'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `
            );

            const published: SubscriptionData<'interactionDispatched'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => published.push(payload));

            await controller.handleInteraction({ ...fakeSlash('ok'), guildId: null });

            expect(published[0]).toMatchObject({ userId: 'u1', guildId: null });
        });

        it('reports refused when a gate stops the handler', async ({ dispatchedFor }) => {
            const published = await dispatchedFor(
                `
                import { Gated, OwnerOnly, SlashHandler, SlashRoute } from '${seedcordPath}';

                @Gated(OwnerOnly())
                @SlashRoute('guarded')
                export class GuardedHandler extends SlashHandler<'guarded'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `,
                'guarded'
            );

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:guarded', outcome: 'refused' });
        });

        it('reports refused when the handler throws a Silence, which is a deliberate stop', async ({
            dispatchedFor
        }) => {
            const published = await dispatchedFor(
                `
                import { Silence, SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('silent')
                export class SilentHandler extends SlashHandler<'silent'> {
                    public async execute() {
                        throw new Silence('blacklisted');
                    }
                }
                `,
                'silent'
            );

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:silent', outcome: 'refused' });
        });

        it('reports failed when a gate throws a reporting Fault since the gate itself broke', async ({
            dispatchedFor
        }) => {
            const published = await dispatchedFor(
                `
                import { defineGate, Fault, Gated, SlashHandler, SlashRoute } from '${seedcordPath}';

                const Broken = defineGate('Broken', () => {
                    throw new Fault({ cause: new Error('permission lookup failed') });
                });

                @Gated(Broken)
                @SlashRoute('brokengate')
                export class BrokenGateHandler extends SlashHandler<'brokengate'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `,
                'brokengate'
            );

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:brokengate', outcome: 'failed' });
        });

        it('reports failed when the handler throws', async ({ dispatchedFor }) => {
            const published = await dispatchedFor(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('boom')
                export class BoomHandler extends SlashHandler<'boom'> {
                    public async execute() {
                        throw new Error('handler exploded');
                    }
                }
                `,
                'boom'
            );

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:boom', outcome: 'failed' });
        });

        it('flags the unhandled default as a fallback and keys the route by kind', async ({ dispatchedFor }) => {
            const published = await dispatchedFor(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('registered')
                export class RegisteredHandler extends SlashHandler<'registered'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `,
                'unregistered'
            );

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:unregistered', fallback: true });
        });

        const MW_BOOM_ROUTE = `
            import { SlashHandler, SlashRoute } from '${seedcordPath}';

            @SlashRoute('mwboom')
            export class MwBoomHandler extends SlashHandler<'mwboom'> {
                public async execute() {
                    await this.event.reply('done');
                }
            }
        `;
        const MW_BOOM_MIDDLEWARE = `
            import { InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

            @RegisterInteractionMiddleware()
            export class BoomMiddleware extends InteractionMiddleware {
                public async execute() {
                    throw new Error('middleware exploded');
                }
            }
        `;

        // only a gate refusal reports refused
        it('reports failed when a middleware throws', async ({ dispatchedFor }) => {
            const published = await dispatchedFor(MW_BOOM_ROUTE, 'mwboom', MW_BOOM_MIDDLEWARE);

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:mwboom', outcome: 'failed' });
        });

        it('lets the handler edit what its middleware deferred', async ({ bootWith }) => {
            const { controller } = await bootWith(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('shared')
                export class SharedHandler extends SlashHandler<'shared'> {
                    public async execute() {
                        await this.send('done');
                    }
                }
                `,
                `
                import { InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

                @RegisterInteractionMiddleware()
                export class Defers extends InteractionMiddleware {
                    public async execute() {
                        await this.defer();
                    }
                }
                `
            );

            const interaction = fakeSlash('shared');
            await controller.handleInteraction(interaction);

            expect(interaction.deferReply).toHaveBeenCalledTimes(1);
            expect(interaction.editReply).toHaveBeenCalledTimes(1);
            expect(interaction.reply).not.toHaveBeenCalled();
        });

        it('skips a middleware whose kinds omit the dispatched kind', async ({ bootWith }) => {
            const { seedcord, controller } = await bootWith(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('ok')
                export class OkHandler extends SlashHandler<'ok'> {
                    public async execute() {
                        await this.send('done');
                    }
                }
                `,
                `
                import { InteractionKind, InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

                @RegisterInteractionMiddleware({ kinds: [InteractionKind.Button] })
                export class ButtonOnly extends InteractionMiddleware<InteractionKind.Button> {
                    public async execute() {
                        await this.defer();
                    }
                }
                `
            );

            const published: SubscriptionData<'interactionDispatched'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => published.push(payload));

            const interaction = fakeSlash('ok');
            await controller.handleInteraction(interaction);

            // the outcome proves the slash dispatch ran
            expect(published[0]).toMatchObject({ routeId: 'slash:ok', outcome: 'handled' });
            expect(interaction.deferReply).not.toHaveBeenCalled();
        });

        describe('after()', () => {
            // a global is the only channel back to the test since the fixture compiles into a temp dir
            const AFTER_PAIR = `
            import { InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

            @RegisterInteractionMiddleware({ priority: 1 })
            export class First extends InteractionMiddleware {
                public async execute() {
                    globalThis.afterCalls.push('First.execute');
                }
                public override async after(result) {
                    globalThis.afterCalls.push('First:' + result.outcome);
                }
            }

            @RegisterInteractionMiddleware({ priority: 2 })
            export class Second extends InteractionMiddleware {
                public async execute() {
                    globalThis.afterCalls.push('Second.execute');
                }
                public override async after(result) {
                    globalThis.afterCalls.push('Second:' + result.outcome);
                }
            }
        `;

            function afterCalls(): string[] {
                return (globalThis as { afterCalls?: string[] }).afterCalls ?? [];
            }

            beforeEach(() => {
                (globalThis as { afterCalls?: string[] }).afterCalls = [];
            });

            it('runs after() in reverse of the chain once the handler settles', async ({ bootWith }) => {
                const { controller } = await bootWith(
                    `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('after')
                export class AfterHandler extends SlashHandler<'after'> {
                    public async execute() {
                        globalThis.afterCalls.push('handler');
                        await this.reply('done');
                    }
                }
                `,
                    AFTER_PAIR
                );

                await controller.handleInteraction(fakeSlash('after'));

                expect(afterCalls()).toEqual([
                    'First.execute',
                    'Second.execute',
                    'handler',
                    'Second:handled',
                    'First:handled'
                ]);
            });

            it('hands after() the refusal when a gate stops the handler', async ({ bootWith }) => {
                const { controller } = await bootWith(
                    `
                import { Gated, OwnerOnly, SlashHandler, SlashRoute } from '${seedcordPath}';

                @Gated(OwnerOnly())
                @SlashRoute('gated')
                export class GatedHandler extends SlashHandler<'gated'> {
                    public async execute() {
                        globalThis.afterCalls.push('handler');
                        await this.reply('done');
                    }
                }
                `,
                    AFTER_PAIR
                );

                await controller.handleInteraction(fakeSlash('gated'));

                expect(afterCalls()).toEqual(['First.execute', 'Second.execute', 'Second:refused', 'First:refused']);
            });

            it('gives the middleware that threw its own after()', async ({ bootWith }) => {
                const { controller } = await bootWith(
                    `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('stopped')
                export class StoppedHandler extends SlashHandler<'stopped'> {
                    public async execute() {
                        globalThis.afterCalls.push('handler');
                    }
                }
                `,
                    `
                import { InteractionMiddleware, RegisterInteractionMiddleware, Silence } from '${seedcordPath}';

                @RegisterInteractionMiddleware({ priority: 1 })
                export class Stops extends InteractionMiddleware {
                    public async execute() {
                        throw new Silence('blocked');
                    }
                    public override async after(result) {
                        globalThis.afterCalls.push('Stops:' + result.outcome);
                    }
                }
                `
                );

                await controller.handleInteraction(fakeSlash('stopped'));

                expect(afterCalls()).toEqual(['Stops:refused']);
            });

            it('keeps the refusal on after() when rendering that refusal throws', async ({ bootWith }) => {
                const { controller } = await bootWith(
                    `
                import { defineGate, Gated, Notice, SlashHandler, SlashRoute } from '${seedcordPath}';

                class ExplodingNotice extends Notice {
                    constructor() {
                        super('refused');
                    }
                    render() {
                        throw new Error('render exploded');
                    }
                }

                const Refuse = defineGate('Refuse', () => {
                    throw new ExplodingNotice();
                });

                @Gated(Refuse)
                @SlashRoute('boomcard')
                export class BoomCardHandler extends SlashHandler<'boomcard'> {
                    public async execute() {
                        await this.reply('never');
                    }
                }
                `,
                    AFTER_PAIR
                );

                await controller.handleInteraction(fakeSlash('boomcard'));

                expect(afterCalls()).toEqual(['First.execute', 'Second.execute', 'Second:refused', 'First:refused']);
            });
        });

        it('skips the chain when the handler constructor throws', async ({ bootWith }) => {
            const { seedcord, controller } = await bootWith(
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('ctorboom')
                export class CtorBoomHandler extends SlashHandler<'ctorboom'> {
                    constructor(...args) {
                        super(...args);
                        throw new Error('ctor exploded');
                    }
                    public async execute() {}
                }
                `,
                `
                import { InteractionMiddleware, RegisterInteractionMiddleware } from '${seedcordPath}';

                @RegisterInteractionMiddleware()
                export class Defers extends InteractionMiddleware {
                    public async execute() {
                        await this.defer();
                    }
                }
                `
            );

            const published: SubscriptionData<'interactionDispatched'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => published.push(payload));

            const interaction = fakeSlash('ctorboom');
            await controller.handleInteraction(interaction);

            // the outcome proves the dispatch reached the constructor
            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:ctorboom', outcome: 'failed' });
            expect(interaction.deferReply).not.toHaveBeenCalled();
        });

        // its own sender doesn't have a dispatch route id since the unhandled default doesn't have a route decorator
        it('publishes one route id across both keys for the unhandled default', async ({ bootWith }) => {
            const { seedcord, controller } = await bootWith(`
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('registered')
                export class RegisteredHandler extends SlashHandler<'registered'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
            `);
            const dispatched: SubscriptionData<'interactionDispatched'>[] = [];
            const written: SubscriptionData<'responseAttempted'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => dispatched.push(payload));
            seedcord.bus.on('responseAttempted', (payload) => written.push(payload));

            await controller.handleInteraction(fakeSlash('unregistered'));

            expect(dispatched[0]?.routeId).toBe('slash:unregistered');
            expect(written[0]?.routeId).toBe('slash:unregistered');
        });

        // both payloads must hold the same route id because a consumer groups the two keys by route
        it('publishes one route id across both keys when a middleware throws', async ({ bootWith }) => {
            const { seedcord, controller } = await bootWith(MW_BOOM_ROUTE, MW_BOOM_MIDDLEWARE);
            const dispatched: SubscriptionData<'interactionDispatched'>[] = [];
            const written: SubscriptionData<'responseAttempted'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => dispatched.push(payload));
            seedcord.bus.on('responseAttempted', (payload) => written.push(payload));

            await controller.handleInteraction(fakeSlash('mwboom'));

            expect(dispatched[0]?.routeId).toBe('slash:mwboom');
            expect(written[0]?.routeId).toBe('slash:mwboom');
        });

        // prefixOf returns '' and routes can't match. a hand-built customId doesn't have a colon
        it('replies to a customId without a route prefix through the unhandled default', async ({ testEnv }) => {
            await testEnv.createDir('interactions');
            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const published: SubscriptionData<'interactionDispatched'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => published.push(payload));

            const interaction = fakeButton('vote');
            await controller.handleInteraction(interaction);

            expect(interaction.reply).toHaveBeenCalledTimes(1);
            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'button:unrouted', kind: 'button', fallback: true });
        });

        it('publishes responseAttempted from the handler own reply, carrying the route id', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Route.ts',
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('replied')
                export class RepliedHandler extends SlashHandler<'replied'> {
                    public async execute() {
                        await this.reply('done');
                    }
                }
                `
            );
            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const sent: SubscriptionData<'responseAttempted'>[] = [];
            seedcord.bus.on('responseAttempted', (payload) => sent.push(payload));

            await controller.handleInteraction(fakeSlash('replied'));

            expect(sent).toHaveLength(1);
            expect(sent[0]).toMatchObject({
                routeId: 'slash:replied',
                method: 'reply',
                outcome: 'sent',
                interactionId: 'i1'
            });
        });

        it('stamps one dispatchId on the dispatch and on the write it made', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Route.ts',
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('joined')
                export class JoinedHandler extends SlashHandler<'joined'> {
                    public async execute() {
                        await this.reply('done');
                    }
                }
                `
            );
            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const dispatched: SubscriptionData<'interactionDispatched'>[] = [];
            const sent: SubscriptionData<'responseAttempted'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => dispatched.push(payload));
            seedcord.bus.on('responseAttempted', (payload) => sent.push(payload));

            await controller.handleInteraction(fakeSlash('joined'));

            const id = dispatched[0]?.dispatchId;
            expect(id).toEqual(expect.any(String));
            expect(sent[0]?.dispatchId).toBe(id);
        });

        it('gives two runs of the same route different dispatchIds', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Route.ts',
                `
                import { SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('again')
                export class AgainHandler extends SlashHandler<'again'> {
                    public async execute() {
                        await this.reply('done');
                    }
                }
                `
            );
            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const dispatched: SubscriptionData<'interactionDispatched'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => dispatched.push(payload));

            await controller.handleInteraction(fakeSlash('again'));
            await controller.handleInteraction(fakeSlash('again'));

            expect(dispatched).toHaveLength(2);
            expect(dispatched[0]?.dispatchId).not.toBe(dispatched[1]?.dispatchId);
        });

        // a constructor Silence matches http since the type-based rule is the same on both transports
        it('reports refused when the handler constructor throws a Silence', async ({ dispatchedFor }) => {
            const published = await dispatchedFor(
                `
                import { Silence, SlashHandler, SlashRoute } from '${seedcordPath}';

                @SlashRoute('ctorsilent')
                export class CtorSilentHandler extends SlashHandler<'ctorsilent'> {
                    constructor(...args) {
                        super(...args);
                        throw new Silence('blocked');
                    }

                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `,
                'ctorsilent'
            );

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:ctorsilent', outcome: 'refused' });
        });

        // a raw non-Error gate throw is user error, the framework reports it and lets it reach the root
        it('reports failed once when a gate throws a value that is not an Error', async ({ testEnv }) => {
            await testEnv.createFile(
                'interactions/Route.ts',
                `
                import { defineGate, Gated, SlashHandler, SlashRoute } from '${seedcordPath}';

                const Raw = defineGate('Raw', () => {
                    throw 'blocked';
                });

                @Gated(Raw)
                @SlashRoute('rawgate')
                export class RawGateHandler extends SlashHandler<'rawgate'> {
                    public async execute() {
                        await this.event.reply('done');
                    }
                }
                `
            );
            const config = testConfig({ interactions: testEnv.resolvePath('interactions') });

            await using seedcord = new Seedcord(config);
            const controller = controllerOf(seedcord);
            await controller.init();

            const published: SubscriptionData<'interactionDispatched'>[] = [];
            seedcord.bus.on('interactionDispatched', (payload) => published.push(payload));

            await expect(controller.handleInteraction(fakeSlash('rawgate'))).resolves.toBeUndefined();

            expect(published).toHaveLength(1);
            expect(published[0]).toMatchObject({ routeId: 'slash:rawgate', outcome: 'failed' });
        });
    });
});

describe('InteractionDispatcher without an interactions folder', () => {
    it("doesn't answer an interaction without a contributed handler", async ({ seedcordWith }) => {
        const seedcord = seedcordWith(testConfig());
        const fire = await listenerOf(controllerOf(seedcord), seedcord);
        const published = vi.fn();
        seedcord.bus.on('anyInteraction', published);
        const interaction = fakeSlash('ping');

        fire(interaction);

        expect(published).not.toHaveBeenCalled();
        expect(interaction.reply).not.toHaveBeenCalled();
    });

    it("runs a plugin's handler", async ({ seedcordWith }) => {
        class Ping extends SlashHandler<never> {
            public async execute(): Promise<void> {
                await this.reply('Pong!');
            }
        }
        storeInteractionRoute(InteractionKind.Slash, 'ping', Ping);
        class Pings extends Plugin {
            public override readonly contributes = [Ping];
        }
        const seedcord = seedcordWith(testConfig());
        seedcord.attach('pings', Pings);
        const fire = await listenerOf(controllerOf(seedcord), seedcord);
        const interaction = fakeSlash('ping');

        fire(interaction);

        await vi.waitFor(() => expect(interaction.reply).toHaveBeenCalled());
    });

    it('runs the handler and middleware of a plugin written against @seedcord/core', async ({ seedcordWith }) => {
        const seedcord = seedcordWith(testConfig()).attach('tags', SharedTags);
        const fire = await listenerOf(controllerOf(seedcord), seedcord);
        const interaction = {
            ...fakeSlash('sharedtag'),
            user: { id: 'u1', username: 'dhruv' },
            options: { getSubcommand: () => null, getSubcommandGroup: () => null, getString: () => 'hello' }
        };

        fire(interaction);

        await vi.waitFor(() => expect(interaction.reply).toHaveBeenCalled());
        expect(interaction.reply.mock.calls[0]?.[0]).toMatchObject({ components: [{ content: 'dhruv: hi there' }] });
        expect(seedcord.tags.seen).toEqual(['sharedtag:u1']);
    });

    it('runs the autocomplete handler of a plugin written against @seedcord/core', async ({ seedcordWith }) => {
        const seedcord = seedcordWith(testConfig()).attach('tags', SharedTags);
        const fire = await listenerOf(controllerOf(seedcord), seedcord);
        const interaction = {
            ...fakeAutocomplete('sharedtag'),
            options: {
                getSubcommand: () => null,
                getSubcommandGroup: () => null,
                getFocused: () => ({ name: 'name', value: 'he' })
            }
        };

        fire(interaction);

        await vi.waitFor(() => expect(interaction.respond).toHaveBeenCalled());
        expect(interaction.respond.mock.calls[0]?.[0]).toEqual([
            { name: 'hello', value: 'hello' },
            { name: 'help', value: 'help' }
        ]);
    });
});
