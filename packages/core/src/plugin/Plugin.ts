import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError, type SeedcordErrorArguments } from '@seedcord/errors/internal';
import { Logger } from '@seedcord/logger';
import { HostPlugins } from '@seedcord/types/internal';

import { getDevChannel } from '#hmr/devChannel';

import { RuntimeBrand, TransportBrand } from './brands';
import { resolveLifecycleSpec } from './lifecycle';
import { commandFilesSlot, loggerSlot, resolvedSpecSlot, scopeSlot, takeAttaching } from './pluginSlots';

import type { CoreBase } from '#interfaces/CoreBase';
import type { DispatchEvent } from '#src/dispatch/DispatchEvent';
import type { DispatchResult, EventDispatchResult } from '#src/dispatch/dispatchResult';
import type { Kv } from '#src/kv/Kv';
import type { KvEvent } from '#src/kv/KvEvent';
import type { RequestEvent, RequestResponse } from '#src/RequestEvent';
import type { RestEvent, RestResponse } from '#src/rest/RestEvent';
import type { SeedcordOnlyMember } from './AttachedPlugin';
import type { PluginLifecycleSpec, ResolvedPluginLifecycleSpec } from './lifecycle';
import type { DeclaredScope, PluginOptions, PluginSpecArgs, RuntimeOf, ScopeAxis, TransportOf } from './options';
import type { DispatchMemberFunctions } from './PluginRegistry';
import type { Attaching, PluginSlots } from './pluginSlots';
import type { WorkAttributes, WorkEvent } from './WorkEvent';
import type { ContributedClass, HmrAware, HmrUpdateEvent } from '@seedcord/types';
import type { RESTPostAPIApplicationCommandsJSONBody } from 'discord-api-types/v10';
import type { AbstractConstructor, Constructor, Promisable } from 'type-fest';

export interface Initializeable {
    init(): Promisable<void>;
}

/** @internal */
export const FixedScope = Symbol('seedcord:plugin:fixed-scope');

// core's Plugin and each transport's Plugin set this on themselves. A plugin class only inherits it
/** @internal */
export const PluginBase = Symbol('seedcord:plugin:base');

/**
 * Base class for a seedcord plugin. Extend it and override the hooks that your plugin needs, like `init()`.
 * `this.core` is the running bot.
 *
 * Take the host as your constructor's first parameter and pass it to `super()`. Add your own parameters after
 * it. `attach()` types them at the call site.
 *
 * A plugin that narrows `transport` or `runtime` in `Opts` passes the same values to `super()`.
 * `attach()` throws when either one differs from the bot's.
 *
 * @typeParam Opts - Where this plugin may attach.
 * @typeParam TCore - The `Core` each transport binds `this.core` to.
 * @typeParam Fixed - The `transport` and `runtime` values a transport's own `Plugin` base sets. Leave it out.
 *
 * @example
 * ```ts
 * class Analytics extends Plugin<{ transport: 'gateway' }> {
 *     constructor(
 *         host: CoreBase,
 *         private readonly apiKey: string
 *     ) {
 *         super(host, { transport: 'gateway', init: { phase: StartupPhase.Login } });
 *     }
 *
 *     public override async init(): Promise<void> {
 *         await this.connect(this.apiKey);
 *     }
 * }
 *
 * seedcord.attach('analytics', Analytics, apiKey);
 * ```
 */
export abstract class Plugin<
    Opts extends PluginOptions = {},
    TCore extends CoreBase = CoreBase,
    Fixed extends ScopeAxis = never
>
    implements HmrAware, PluginSlots
{
    /** @internal */
    protected static readonly [FixedScope]: Partial<DeclaredScope> = {};
    /** @internal */
    protected static readonly [PluginBase] = true;

    // phantom, never set at runtime.
    /** @internal */
    declare readonly [TransportBrand]?: TransportOf<Opts>;
    /** @internal */
    declare readonly [RuntimeBrand]?: RuntimeOf<Opts>;

    /** @internal */
    readonly [resolvedSpecSlot]: ResolvedPluginLifecycleSpec;
    /** @internal */
    readonly [loggerSlot]: Logger;
    /** @internal */
    readonly [scopeSlot]: DeclaredScope;
    /** @internal */
    readonly [commandFilesSlot]: string[] = [];

    /** Logs under the plugin's class name, on the channel its attach key sets. */
    protected readonly logger: Logger;

    readonly #attachment: Attaching | undefined;

    // CoreBase here keeps the augmented Core out of ConstructorParameters, which attach reads
    constructor(
        private readonly host: CoreBase,
        ...[spec]: PluginSpecArgs<Opts, Fixed>
    ) {
        const attachment = takeAttaching();
        this.#attachment = attachment;

        this.logger = new Logger(this.constructor.name, attachment && { channel: attachment.key });
        this[loggerSlot] = this.logger;
        this[resolvedSpecSlot] = resolveLifecycleSpec(spec, this.constructor.name);

        const passed: (PluginLifecycleSpec & Partial<DeclaredScope>) | undefined = spec;
        const fixed = new.target[FixedScope];
        this[scopeSlot] = {
            transport: fixed.transport ?? passed?.transport ?? 'any',
            runtime: fixed.runtime ?? passed?.runtime ?? 'any'
        };
    }

    /** The host, typed to the transport whose `Plugin` base this class extends. */
    protected get core(): TCore {
        // justified: each transport binds TCore to the Core its own host satisfies
        return this.host as TCore;
    }

    /**
     * Returns the plugin that contributed `instance`'s class. The attach key doesn't matter because it
     * reads the bot from `instance.core`. Call it from any class in your `contributes` list that has a public `core`.
     *
     * It returns the new instance after `seedcord dev` reloads the plugin.
     *
     * @throws A **SeedcordTypeError** when `instance`'s class is missing from every `contributes` list on that bot.
     * @throws A **SeedcordTypeError** when you call it on your own plugin class, like `Polls.of(this)`, and a different plugin lists `instance`'s class.
     * @example
     * ```ts
     * import type { Polls } from './Polls';
     *
     * public async execute(): Promise<void> {
     *     await Plugin.of<Polls>(this).record(this.user.id);
     * }
     * ```
     */
    // the second `this` type lets a handler call Plugin.of<Polls>(this) after `import type`. a value import of its plugin makes a cycle
    public static of<TPlugin extends PluginLike>(
        this: AbstractConstructor<TPlugin, never[]> | AbstractConstructor<PluginLike, never[]>,
        instance: ContributedInstance<TPlugin>
    ): TPlugin {
        const contributor = instance.core[HostPlugins].contributorOf(instance);
        if (!contributor) {
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginOfNotContributed, [
                this.name,
                instance.constructor.name
            ]);
        }
        // the bases skip this check because a core-based plugin isn't an instance of gateway's Plugin
        const calledOnBase = Object.hasOwn(this, PluginBase);
        if (!calledOnBase && !(contributor instanceof this)) {
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginOfOtherPlugin, [
                this.name,
                instance.constructor.name,
                contributor.constructor.name
            ]);
        }
        // justified: this trusts the caller's TPlugin because ContributedInstance<TPlugin> only checks the instance's shape
        return contributor as TPlugin;
    }

    /**
     * This plugin's records in the bot's `config.kv`, stored under its attach key. If the bot attaches
     * one plugin class twice, each copy gets its own records. Renaming the attach key leaves the records
     * under the old key behind.
     *
     * @throws A **SeedcordTypeError** when something built the plugin with `new` outside `attach()`.
     * @example
     * ```ts
     * // works in a field initializer, the constructor, and every method
     * private readonly jobs = this.kv.collection<Job>('job');
     * ```
     */
    protected get kv(): Kv {
        return this.#attached('this.kv').kv;
    }

    /**
     * Runs in `StartupPhase.Configuration` by default.
     * Move it to a different phase with the {@link PluginLifecycleSpec}.
     */
    init?(): Promisable<void>;

    /**
     * Runs in the Ready phase after every attached plugin's `init()` has resolved. The other Ready
     * tasks run alongside it, including the http server binding its port.
     *
     * Override it when your work needs a logged-in client or a resolved application id.
     */
    ready?(): Promisable<void>;

    /**
     * Runs during teardown, in `ShutdownPhase.Disconnect` by default. seedcord skips it when `init()`
     * has thrown.
     *
     * When `init()` outlasts its timeout, seedcord calls this once that `init()` resolves, outside any
     * shutdown phase. The process must still be alive for that call to happen.
     */
    dispose?(): Promisable<void>;

    /**
     * Answers a web request sent to the bot. seedcord calls this on each plugin in attach order and
     * answers with the first `Response`. On an http bot, Discord's interactions go to the
     * interactions engine and never reach this method. Return `undefined` to pass the request on. If
     * this method throws, seedcord logs the error on this plugin's logger and answers the request
     * with a 500.
     *
     * Check the path before you await anything because the plugins after yours wait for this
     * method. On a server, requests reach it once the Ready phase begins. It can run before
     * `ready()` finishes, and before an `init()` that you moved to Ready.
     *
     * @throws seedcord throws a **SeedcordError** when this method reads or locks the body without answering the request.
     * @example
     * ```ts
     * public fetch(request: Request): Response | undefined {
     *     if (new URL(request.url).pathname !== '/status') return undefined;
     *     return Response.json({ ok: true });
     * }
     * ```
     */
    fetch?(request: Request): Promisable<Response | undefined>;

    /**
     * Returns data that `seedcord codegen` writes into the bot's `seedcord-gen.ts` as a type.
     * Read it back with `Generated<typeof YourPlugin>`. Return plain data, or classes and objects
     * that a project file or your plugin's package exports. The class needs a `static readonly id`.
     *
     * `seedcord codegen` calls this without running `init()`. Read only what the constructor stored
     * and the bot's files.
     */
    codegen?(): Promise<unknown>;

    /**
     * Adds values that every handler can read. Each key becomes a member, like `this.tag`, and its
     * function returns the value. Gates and `Notice.render` read the same values on `ctx`.
     *
     * Seedcord calls each function once per interaction and once per event that has a handler.
     *
     * `attach()` throws if seedcord already uses one of these keys, like `reply`, if another plugin on the
     * bot uses it, or if the bot attaches this plugin twice.
     *
     * @example
     * ```ts
     * public override readonly dispatchMembers = {
     *     tag: (origin: DispatchOrigin) => `${origin.guildId}:${origin.userId}`
     * };
     * ```
     */
    declare public readonly dispatchMembers?: DispatchMemberFunctions;

    /**
     * Classes this plugin adds to the bot, the same as files in the bot's own folders: commands,
     * interaction and event handlers, middleware, subscribers, and the kinds that other plugins collect.
     * Set it in a field or the constructor because the CLI reads it without running `init()`.
     *
     * `attach()` throws if the bot attaches this plugin twice, or if another plugin on the bot contributes
     * the same class.
     */
    public readonly contributes: readonly ContributedClass[] = [];

    /**
     * Changes commands before seedcord sends them to Discord. Write your changes onto these objects,
     * like setting `name_localizations`. Each command appears once, even when it deploys to several guilds.
     *
     * If it throws, the deploy stops, and so do `seedcord codegen`, a Workers build, `seedcord commands deploy`,
     * and `seedcord commands list`.
     *
     * The CLI calls this without running `init()`. Read only what the constructor stored and the bot's files.
     */
    prepareCommands?(commands: readonly RESTPostAPIApplicationCommandsJSONBody[]): Promisable<void>;

    /**
     * Wraps each dispatch. `dispatchMembers`, the middleware, the gates, and the handler run inside
     * any `AsyncLocalStorage` value that the hook sets, like an OpenTelemetry span. seedcord calls it once around the
     * whole dispatch, then once around each step.
     *
     * Call `next()` exactly once and await it. It resolves with that step's {@link DispatchResult}.
     */
    aroundDispatch?(event: DispatchEvent, next: () => Promise<DispatchResult | EventDispatchResult>): Promise<void>;

    /**
     * Wraps each request to a plugin's `fetch` or the interactions engine. It also wraps the 404 that a
     * gateway bot sends when a request misses every plugin route. It doesn't run for health checks or for
     * static files from the `client` folder. If a Workers bot doesn't have any plugin routes, it answers
     * every request that isn't a POST with a 404 before this hook runs. `next()` resolves with the response.
     */
    aroundRequest?(event: RequestEvent, next: () => Promise<RequestResponse>): Promise<void>;

    /**
     * Wraps each Discord REST call that the bot makes, discord.js's own calls included. `next()` resolves
     * with the response, or rejects with the call's own error, like a `DiscordAPIError` for a 403.
     */
    aroundRest?(event: RestEvent, next: () => Promise<RestResponse>): Promise<void>;

    /**
     * Wraps each call that `core.kv`, a plugin's `this.kv`, and seedcord's rate limits make to the kv
     * driver. Listing a collection doesn't run this hook, but the reads and deletes that `entries()` makes for
     * expired records do. `next()` resolves with the driver's result or rejects with a `CoreKvDriverFailed`
     * error. A kv call from the hook's own code skips this plugin's hooks.
     */
    aroundKv?(event: KvEvent, next: () => Promise<unknown>): Promise<void>;

    /**
     * Wraps the work that another plugin runs through its `this.around()`, like a task from
     * `@seedcord/plugin-tasks`. `next()` resolves with the work's result or rejects with its error.
     */
    aroundWork?(event: WorkEvent, next: () => Promise<unknown>): Promise<void>;

    /**
     * Runs `work` inside every attached plugin's `aroundWork` hook, this plugin's own included. Use it for
     * work that seedcord doesn't start itself, like a job on a timer. A tracing plugin can then wrap that work.
     *
     * @param name - What the work is, like `task`. `aroundWork` hooks get it as `event.name`.
     * @param attributes - Details about this run, like a task's key.
     * @throws A **SeedcordError** if a hook throws or breaks before it calls `next()`. `work` doesn't run then.
     * @throws A **SeedcordTypeError** with `CorePluginOutsideAttach` if `attach()` didn't build this plugin.
     */
    protected around<Result>(name: string, attributes: WorkAttributes, work: () => Promise<Result>): Promise<Result> {
        const { key } = this.#attached('this.around()');
        return this.host[HostPlugins].around.work(() => ({ plugin: key, name, attributes }), work);
    }

    #attached(member: SeedcordErrorArguments<SeedcordErrorCode.CorePluginOutsideAttach>[1]): Attaching {
        if (!this.#attachment) {
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginOutsideAttach, [this.constructor.name, member]);
        }
        return this.#attachment;
    }

    /**
     * Rejects the options this plugin got.
     *
     * @param reason - Why the options are invalid.
     * @throws A **SeedcordTypeError** every time, with the plugin class name and `reason` in its message.
     */
    protected rejectOptions(reason: string): never {
        throw new SeedcordTypeError(SeedcordErrorCode.PluginOptionsRejected, [this.constructor.name, reason]);
    }

    /** Override to reload plugin state on an HMR update. */
    public onHmr(_event: HmrUpdateEvent): Promisable<void> {
        return Promise.resolve();
    }

    /**
     * Registers critical file patterns that should trigger a full restart when changed in Dev HMR.
     * @param patterns - Glob patterns. A relative one resolves against `root` from `seedcord.config.ts`.
     * A pattern that starts with `!` excludes the files it matches from the other patterns in this call.
     */
    protected registerCriticalFiles(patterns: string[]): void {
        getDevChannel()?.send('seedcord:register-critical-files', { patterns });
    }

    /**
     * Tells `seedcord dev` which files your `prepareCommands` reads. Saving one of them in `seedcord dev`
     * shows the command refresh prompt.
     * @param patterns - Glob patterns. A relative one resolves against `root` from `seedcord.config.ts`.
     * A pattern that starts with `!` excludes the files it matches.
     */
    protected registerCommandFiles(patterns: string[]): void {
        this[commandFilesSlot].push(...patterns);
    }
}

/** @internal */
export function extendsThisCorePlugin(value: unknown): value is PluginCtor {
    return typeof value === 'function' && value.prototype instanceof Plugin;
}

export type { PluginLifecycleSpec } from './lifecycle';
export type { PluginOptions } from './options';

// a bound of Plugin<{}> rejects every plugin that declares an option since Plugin<A> and Plugin<B>
// are mutually unassignable. no member here may depend on Opts.
/** @internal */
export type PluginLike = Pick<Plugin, SeedcordOnlyMember | keyof PluginSlots>;

// a `CoreBase` first parameter rejects a narrowing ctor on its own, and it also collapses
// `InstanceType<Ctor>` to `PluginLike` at every attach call. CoreParamAssert checks it instead.
/** @internal */
export type PluginCtor<TPlugin extends PluginLike = PluginLike> = Constructor<TPlugin>;

// Plugin.of() reads the bot from core. a class in TPlugin's contributes counts only when its instances have a public core
type ContributedInstance<TPlugin extends PluginLike> = Extract<
    InstanceType<TPlugin['contributes'][number]>,
    { readonly core: CoreBase }
>;
