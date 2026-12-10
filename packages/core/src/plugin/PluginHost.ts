import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError, SeedcordTypeError } from '@seedcord/errors/internal';
import { FRAMEWORK_CHANNELS, LoggerChannelRegistry } from '@seedcord/logger';
import { HOST_CONTRACT, HostContract, HostPlugins, HostReader, HostSeedcordKv } from '@seedcord/types/internal';

import { forwardLogsToCli } from '#hmr/forwardLogsToCli';
import { connectDevChannel, HmrManager } from '#hmr/HmrManager';
import { Kv } from '#src/kv/Kv';
import { MemoryDriver } from '#src/kv/MemoryDriver';
import { reportUnknownFault } from '#src/notices/reportUnknownFault';
import { KvRateLimiter } from '#src/rateLimiter/KvRateLimiter';
import { reportWaitUntilRejections, waitUntil } from '#src/requestScope';
import { Bus } from '#subscribers/Bus';

import { extendsThisCorePlugin } from './Plugin';
import { PluginRegistry } from './PluginRegistry';
import { constructAttached, declaredScopeOf, resolvedLifecycleSpecOf } from './pluginSlots';
import { splitPluginKey } from './splitPluginKey';

import type { CoreBase } from '#interfaces/CoreBase';
import type { AnyInteractionReader } from '#src/handlers/InteractionReader';
import type { RunKv } from '#src/kv/GuardedDriver';
import type { AttachableCtor, Attached, AttachKeyAssert, PluginArgs } from './attachTypes';
import type { DeclaredScope, Runtime, Transport } from './options';
import type { PluginCtor, PluginLike } from './Plugin';
import type { Attachment, Replacement } from './PluginRegistry';
import type { REST } from '@discordjs/rest';
import type { Config, IRateLimiter } from '@seedcord/types';

const RESERVED_KEYS: ReadonlySet<string> = new Set(FRAMEWORK_CHANNELS);

const sealSlot = Symbol('seedcord:host:seal');
const rebuildSlot = Symbol('seedcord:host:rebuild');
const replaceSlot = Symbol('seedcord:host:replace');

export const HostHmr = Symbol('seedcord:host:hmr');

/** Base class for a plugin host. */
export abstract class PluginHost<BotT extends Transport, BotRt extends Runtime> implements CoreBase {
    public abstract readonly config: Config;
    public abstract readonly rest: REST;
    public abstract readonly applicationId: string;
    public abstract readonly url: URL;
    /** @internal */
    public abstract readonly [HostReader]: AnyInteractionReader;

    /** @see {@link Bus} */
    public readonly bus: Bus;
    /** @see {@link Kv} */
    public readonly kv: Kv;
    /** @see {@link IRateLimiter} */
    public readonly rateLimiter: IRateLimiter;

    #sealed = false;
    readonly #groups = new Map<string, Record<string, PluginLike>>();
    readonly #scope: { readonly transport: BotT; readonly runtime: BotRt };

    /** @internal */
    public readonly [HostHmr]: HmrManager | undefined;

    /** @internal */
    public readonly [HostSeedcordKv]: Kv;

    /** @internal */
    public readonly [HostPlugins] = new PluginRegistry((caught, hook) => reportUnknownFault(this, caught, hook));

    /** @internal */
    public readonly [HostContract] = HOST_CONTRACT;

    static #isInstantiated = false;

    constructor(transport: BotT, runtime: BotRt, driver: Config['kv']) {
        // check first. a second host would take the hooks below away from the live one
        if (PluginHost.#isInstantiated) throw new SeedcordError(SeedcordErrorCode.CoreSingletonViolation);
        PluginHost.#isInstantiated = true;
        const cli = connectDevChannel();
        // workerd's logs reach the CLI only as console lines. a node bot alrdy shares the CLI's process
        if (cli && runtime === 'edge') forwardLogsToCli();
        this[HostHmr] = HmrManager.listenTo(cli);
        this.#scope = { transport, runtime };
        this.bus = new Bus(this);
        LoggerChannelRegistry.instance.trackSinkRuns(waitUntil);
        reportWaitUntilRejections((caught) => reportUnknownFault(this, caught, 'waitUntil'));
        const kvDriver = driver ?? new MemoryDriver();
        this.kv = new Kv(kvDriver, this.#runKv, 'app');
        // a bot's own collection names can't clash with seedcord's records under this owner
        this[HostSeedcordKv] = new Kv(kvDriver, this.#runKv, 'seedcord');
        this.rateLimiter = new KvRateLimiter(this[HostSeedcordKv]);
    }

    // reads the hooks on each call because plugins attach after the constructor builds the kvs
    readonly #runKv: RunKv = (event, work) => this[HostPlugins].around.kv(event, work);

    /** @see {@link CoreBase.transport} */
    public get transport(): BotT {
        return this.#scope.transport;
    }

    /** @see {@link CoreBase.runtime} */
    public get runtime(): BotRt {
        return this.#scope.runtime;
    }

    /** @internal lets the next host construct after this one shuts down */
    protected static release(): void {
        PluginHost.#isInstantiated = false;
    }

    /** @internal */
    public [sealSlot](): void {
        this.#sealed = true;
    }

    /**
     * Attaches a plugin under `key`. Read the instance back as `core[key]`. `seedcord codegen`
     * writes the `Core` augmentation that types it there.
     *
     * Put one dot in the key to nest the plugin under a group. `'services.users'` reads back as
     * `core.services.users`. Each name holds one plugin or one group.
     *
     * Startup runs each plugin's `init()` in attach order within its phase. A node bot starts in
     * `start()`. An edge bot starts on its first request.
     *
     * Attaching a plugin whose `transport` or `runtime` differs from this host fails to compile.
     * Take `CoreBase` as your constructor's first parameter. `attach()` passes it for you.
     * A narrower one fails to compile here.
     *
     * @param key - Also the channel that the plugin logs on, dots included.
     * @param args - Whatever your constructor takes after the host.
     * @throws A **SeedcordError** when you attach after the bot has started.
     * @throws A **SeedcordTypeError** when `key` is taken, reserved, or malformed.
     * @throws A **SeedcordTypeError** when the plugin extends `Plugin` from another copy of `@seedcord/core`.
     * @throws A **SeedcordTypeError** when another plugin uses a key from this plugin's `dispatchMembers`.
     * @throws A **SeedcordTypeError** when seedcord already uses a key from this plugin's `dispatchMembers`.
     * @throws A **SeedcordTypeError** when the plugin's `transport` or `runtime` differs from this host and the types were bypassed.
     * @example
     * ```ts
     * seedcord.attach('db', Mongoose, { uri: 'mongodb://...', name: 'seedcord', dir: ... });
     * ```
     */
    public attach<Key extends string, Ctor extends PluginCtor>(
        this: this,
        key: AttachKeyAssert<Key, this>,
        Plugin: AttachableCtor<Ctor, BotT, BotRt>,
        ...args: PluginArgs<Ctor>
    ): this & Attached<Key, InstanceType<Ctor>>;
    public attach<Key extends string, Ctor extends PluginCtor>(
        this: this,
        key: Key,
        Plugin: Ctor,
        ...args: PluginArgs<Ctor>
    ): this & Attached<Key, InstanceType<Ctor>> {
        if (this.#sealed) {
            throw new SeedcordError(SeedcordErrorCode.CorePluginAfterInit);
        }

        const { head, leaf } = splitPluginKey(key);

        // runs before assertFree because some reserved channels are also host members
        if (RESERVED_KEYS.has(head)) {
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginReservedChannel, [head]);
        }

        if (head === '' || leaf === '') {
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginKeyMalformed, [key, 'has an empty part.']);
        }
        if (leaf?.includes('.')) {
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginKeyMalformed, [key, 'has more than one dot.']);
        }
        this.#assertFree(head, leaf, key);

        const attachment = this.#construct(key, Plugin, args);
        this[HostPlugins].add(attachment);
        this.#place(attachment);
        return this as this & Attached<Key, InstanceType<Ctor>>;
    }

    /** @internal */
    public [rebuildSlot](old: Attachment, Plugin: PluginCtor): Replacement {
        return this[HostPlugins].prepareReplace(old, this.#construct(old.key, Plugin, old.args));
    }

    /** @internal */
    public [replaceSlot](replacement: Replacement): void {
        this[HostPlugins].replace(replacement);
        this.#place(replacement.next);
    }

    #construct(key: string, Plugin: PluginCtor, args: readonly unknown[]): Attachment {
        const { name } = Plugin;
        if (!extendsThisCorePlugin(Plugin))
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginFromOtherCore, [name]);

        const kv = new Kv(this.kv.driver, this.#runKv, 'plugins', key);
        const instance = constructAttached(key, kv, () => new Plugin(this, ...args));
        this.#assertScope(name, declaredScopeOf(instance));
        return { key, instance, spec: resolvedLifecycleSpecOf(instance), args };
    }

    #place({ key, instance }: Attachment): void {
        const { head, leaf } = splitPluginKey(key);
        if (leaf === undefined) Object.assign(this, { [key]: instance });
        else this.#groupFor(head)[leaf] = instance;
    }

    #assertFree(head: string, leaf: string | undefined, key: string): void {
        if (leaf === undefined) {
            if (this.#groups.has(key)) throw new SeedcordTypeError(SeedcordErrorCode.CorePluginKeyHoldsGroup, [key]);
            if (key in this) throw new SeedcordTypeError(SeedcordErrorCode.CorePluginKeyExists, [key]);
            return;
        }

        const group = this.#groups.get(head);
        if (!group) {
            if (head in this) throw new SeedcordTypeError(SeedcordErrorCode.CorePluginGroupTaken, [head, key]);
            return;
        }
        if (Object.hasOwn(group, leaf)) throw new SeedcordTypeError(SeedcordErrorCode.CorePluginKeyExists, [key]);
    }

    // the types already reject a mismatch. plain JS and casts reach this.
    #assertScope(pluginName: string, declared: DeclaredScope): void {
        for (const axis of ['transport', 'runtime'] as const) {
            const host = this.#scope[axis];
            if (declared[axis] === 'any' || declared[axis] === host) continue;
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginScopeMismatch, [
                pluginName,
                axis,
                declared[axis],
                host
            ]);
        }
    }

    #groupFor(head: string): Record<string, PluginLike> {
        const existing = this.#groups.get(head);
        if (existing) return existing;

        // a null prototype makes a leaf called __proto__ or valueOf an ordinary key
        const group = Object.create(null) as Record<string, PluginLike>;
        this.#groups.set(head, group);
        Object.assign(this, { [head]: group });
        return group;
    }
}

export function sealAttachments(host: Pick<PluginHost<Transport, Runtime>, typeof sealSlot>): void {
    host[sealSlot]();
}

export function rebuildAttachment(
    host: Pick<PluginHost<Transport, Runtime>, typeof rebuildSlot>,
    old: Attachment,
    Plugin: PluginCtor
): Replacement {
    return host[rebuildSlot](old, Plugin);
}

export function replaceAttachment(
    host: Pick<PluginHost<Transport, Runtime>, typeof replaceSlot>,
    replacement: Replacement
): void {
    host[replaceSlot](replacement);
}
