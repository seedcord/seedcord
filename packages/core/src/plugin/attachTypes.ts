import type { CoreBase } from '#interfaces/CoreBase';
import type { ScopedSpec } from './brands';
import type { Runtime, RuntimeAssert, Transport, TransportAssert } from './options';
import type { PluginCtor, PluginLike } from './Plugin';
import type { FrameworkChannel } from '@seedcord/types';

type Tail<TArgs extends unknown[]> = TArgs extends [unknown, ...infer R] ? R : never;

/** @internal */
export type PluginArgs<Ctor extends PluginCtor> =
    InheritsScopedConstructor<Ctor> extends true ? [] : Tail<ConstructorParameters<Ctor>>;

// a narrowed plugin without a constructor of its own inherits the base one, whose spec has ScopedSpec
type InheritsScopedConstructor<Ctor extends PluginCtor> =
    Tail<ConstructorParameters<Ctor>> extends [infer Spec, ...unknown[]]
        ? typeof ScopedSpec extends keyof Spec
            ? true
            : false
        : false;

/** @internal */
export type Attached<Key extends string, Instance> = Key extends `${infer Group}.${infer Leaf}`
    ? Record<Group, Record<Leaf, Instance>>
    : Record<Key, Instance>;

// Object's keys are here because attach writes the key onto the host, where toString would shadow Object.prototype's
// eslint-disable-next-line @typescript-eslint/no-wrapper-object-types -- lint:fix swaps this for `keyof object`, which is never
type HostMember<Host> = keyof Host | keyof Object;

// a string argument against an object type renders only as `string is not assignable`
/** @internal */
export type AttachKeyAssert<Key extends string, Host> = Key extends ''
    ? 'A plugin key needs a name.'
    : Key extends `${infer Group}.${infer Leaf}`
      ? Leaf extends `${string}.${string}`
          ? `'${Key}' has more than one dot. A plugin key takes one dot at most.`
          : '' extends Group | Leaf
            ? `'${Key}' has an empty part. Write a group and a plugin name around the dot, like 'services.users'.`
            : Group extends FrameworkChannel
              ? `'${Group}' is a channel the framework logs on. Pick another group name.`
              : Group extends keyof Host
                ? Host[Group] extends PluginLike
                    ? `'${Group}' already holds a plugin, so '${Leaf}' cannot nest inside it.`
                    : Host[Group] extends Record<string, PluginLike>
                      ? Leaf extends keyof Host[Group]
                          ? `'${Key}' is already attached.`
                          : Key
                      : `'${Group}' is already a member on the bot. Pick another group name.`
                : Group extends HostMember<Host>
                  ? `'${Group}' is already a member on the bot. Pick another group name.`
                  : Key
      : Key extends FrameworkChannel
        ? `'${Key}' is a channel the framework logs on. Pick another plugin key.`
        : Key extends keyof Host
          ? Host[Key] extends PluginLike
              ? `'${Key}' is already attached.`
              : Host[Key] extends Record<string, PluginLike>
                ? `'${Key}' already holds a group of plugins. Attach this one under a name of its own.`
                : `'${Key}' is already a member on the bot. Pick another plugin key.`
          : Key extends HostMember<Host>
            ? `'${Key}' is already a member on the bot. Pick another plugin key.`
            : Key;

type CoreParamTooNarrow = Record<
    'this plugin constructor must take CoreBase as its first parameter and read the transport Core off this.core',
    never
>;

// a first parameter typed as one transport's Core fails here because attach() passes the bot as a CoreBase
type CoreParamAssert<Ctor extends PluginCtor> = CoreBase extends ConstructorParameters<Ctor>[0]
    ? unknown
    : CoreParamTooNarrow;

type ConstructorMissing = Record<
    "this plugin narrows its transport or runtime. Give it a constructor that passes them to super(), like super(host, { runtime: 'server' })",
    never
>;

type OwnConstructorAssert<Ctor extends PluginCtor> =
    InheritsScopedConstructor<Ctor> extends true ? ConstructorMissing : unknown;

type AttachAsserts<Ctor extends PluginCtor, BotT extends Transport, BotRt extends Runtime> = TransportAssert<
    InstanceType<Ctor>,
    BotT
> &
    RuntimeAssert<InstanceType<Ctor>, BotRt> &
    CoreParamAssert<Ctor> &
    OwnConstructorAssert<Ctor>;

// typescript can't infer Ctor from a generic class through `Ctor & AttachAsserts`. every assert returns unknown to pass.
/** @internal */
export type AttachableCtor<Ctor extends PluginCtor, BotT extends Transport, BotRt extends Runtime> =
    unknown extends AttachAsserts<Ctor, BotT, BotRt> ? Ctor : AttachAsserts<Ctor, BotT, BotRt>;
