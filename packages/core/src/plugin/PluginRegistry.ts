import { SeedcordErrorCode, paint } from '@seedcord/errors';
import { SeedcordError, SeedcordTypeError } from '@seedcord/errors/internal';
import { asError } from '@seedcord/utils/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

import { MemberValues } from '#src/dispatch/DispatchContext';
import { pluginLoggerOf, readsCommandFile } from '#src/plugin/pluginSlots';
import { runAround } from '#src/plugin/runAround';
import { requestPath } from '#src/requestPath';

import type { DispatchContext } from '#src/dispatch/DispatchContext';
import type { DispatchEvent } from '#src/dispatch/DispatchEvent';
import type { DispatchOrigin } from '#src/dispatch/DispatchOrigin';
import type { DispatchResult } from '#src/dispatch/dispatchResult';
import type { ResolvedPluginLifecycleSpec } from './lifecycle';
import type { PluginLike } from './Plugin';
import type { AroundHook, BrokenHook, HookChain } from './runAround';
import type { SeedcordErrorArguments } from '@seedcord/errors/internal';
import type { ContributedClass } from '@seedcord/types';
import type { HostPlugins, SeedcordInstance } from '@seedcord/types/internal';
import type { RESTPostAPIApplicationCommandsJSONBody } from 'discord-api-types/v10';
import type { LastArrayElement, Tagged } from 'type-fest';

export interface Attachment {
    readonly key: string;
    readonly instance: PluginLike;
    readonly spec: ResolvedPluginLifecycleSpec;
    // the arguments attach() got after the plugin class. seedcord dev constructs the saved class with them
    readonly args: readonly unknown[];
}

export type Contribution = SeedcordInstance[typeof HostPlugins]['contributions'][number];

export function contributionOf({ key, instance }: Attachment): Contribution {
    return { key, classes: instance.contributes };
}

function chain<Event, Result>(
    name: string,
    list: readonly Attachment[],
    hookOf: (plugin: PluginLike) => AroundHook<Event, Result> | undefined
): HookChain<Event, Result> {
    const hooks = list.flatMap((attachment) => {
        const hook = hookOf(attachment.instance);
        return hook ? [{ label: labelOf(attachment), hook }] : [];
    });
    return { name, hooks };
}

type ChainFor<Hook> = Hook extends AroundHook<infer Event, infer Result> ? HookChain<Event, Result> : never;

interface AroundHooks {
    readonly aroundDispatch: ChainFor<PluginLike['aroundDispatch']>;
}

function hooksOf(list: readonly Attachment[]): AroundHooks {
    return {
        aroundDispatch: chain('aroundDispatch', list, (plugin) => plugin.aroundDispatch?.bind(plugin))
    };
}

// only prepareReplace() makes one. it checks the new plugin's members first
export type Replacement = Tagged<{ readonly old: Attachment; readonly next: Attachment }, 'Replacement'>;

export type DispatchMemberFunctions = Readonly<Record<string, (origin: DispatchOrigin) => unknown>>;

interface HandlerClass {
    readonly name: string;
    readonly prototype: object;
}

// each transport's test fails if a handler method or gate field is missing here
const RESERVED_MEMBERS: ReadonlySet<string> = new Set([
    'after',
    'api',
    'appGuildPermissions',
    'appPermissions',
    'channelId',
    'channels',
    'core',
    'decodedRoute',
    'defer',
    'deferUpdate',
    'delete',
    'developerUsername',
    'dispatch',
    'edit',
    'ensureSourceMessage',
    'event',
    'eventName',
    'execute',
    'fields',
    'focused',
    'followUp',
    'getEvent',
    'guild',
    'guildId',
    'guildLocale',
    'interaction',
    'kind',
    'logger',
    'match',
    'member',
    'memberGuildPermissions',
    'memberPermissions',
    'memberRoleIds',
    'members',
    'options',
    'params',
    'payload',
    'reader',
    'reply',
    'respond',
    'roles',
    'route',
    'send',
    'sender',
    'showModal',
    'target',
    'targetMember',
    'update',
    'user',
    'userId',
    'userLocale',
    'users',
    'uuid',
    'values'
]);

// a key like constructor would replace this.constructor on every handler
function isReservedMember(name: string): boolean {
    return RESERVED_MEMBERS.has(name) || name in Object.prototype;
}

function throwTaken(member: string, first: string, second: string, note?: string): never {
    throw new SeedcordTypeError(SeedcordErrorCode.CoreDuplicateName, [
        'dispatch member',
        member,
        [first, second],
        note
    ]);
}

type SharedByCopies = LastArrayElement<SeedcordErrorArguments<SeedcordErrorCode.CorePluginAttachedTwice>>;

function sharedByCopies(instance: PluginLike): SharedByCopies | undefined {
    if (Object.keys(instance.dispatchMembers ?? {}).length > 0) return 'dispatchMembers';
    if (instance.contributes.length > 0) return 'contributes';
    return undefined;
}

function labelOf({ key, instance }: Attachment): string {
    return `${paint.sky(instance.constructor.name)} at ${paint.sky(key)}`;
}

async function answerFrom(plugin: PluginLike, request: Request): Promise<Response | undefined> {
    try {
        return await plugin.fetch?.(request);
    } catch (caught) {
        pluginLoggerOf(plugin).error(`fetch threw on ${request.method} ${requestPath(request.url)}`, caught);
        return new Response(null, { status: HttpStatus.InternalServerError });
    }
}

interface ClaimedMember {
    readonly key: string;
    readonly plugin: string;
    readonly instance: PluginLike;
    readonly build: (origin: DispatchOrigin) => unknown;
}

// the attached plugins in attach order, and the dispatch members they add
export class PluginRegistry {
    private readonly claimed = new Map<string, ClaimedMember>();
    private readonly list: Attachment[] = [];
    // attach throws on a second plugin for one class. that keeps Plugin.of() down to one answer
    // by attach key because seedcord dev swaps the attachment and keeps the key
    private readonly contributors = new WeakMap<object, string>();
    // every FolderExports on the bot writes here. the warning at the end of Ready reads it
    private readonly loaded = new WeakSet<ContributedClass>();
    // built on add and replace because kv and REST calls run these several times per dispatch
    private hooks = hooksOf([]);

    public get attachments(): readonly Attachment[] {
        return this.list;
    }

    public get keys(): readonly string[] {
        return this.list.map((attachment) => attachment.key);
    }

    public get members(): readonly { readonly key: string; readonly member: string }[] {
        return this.claimed
            .entries()
            .map(([member, { key }]) => ({ key, member }))
            .toArray();
    }

    public readsCommandFile(file: string): boolean {
        return this.list.some(({ instance }) => readsCommandFile(instance, file));
    }

    // a bot's subclass of a contributed class finds the plugin through its base
    public contributorOf(instance: object): PluginLike | undefined {
        for (let ctor: unknown = instance.constructor; typeof ctor === 'function'; ctor = Object.getPrototypeOf(ctor)) {
            const key = this.contributors.get(ctor);
            if (key !== undefined) return this.attachedAt(key).instance;
        }
        return undefined;
    }

    private attachedAt(key: string): Attachment {
        const attachment = this.list.find((candidate) => candidate.key === key);
        // unreachable while nothing detaches a plugin
        if (!attachment) throw new SeedcordError(SeedcordErrorCode.CorePluginKeyUnattached, [key]);
        return attachment;
    }

    public get contributions(): readonly Contribution[] {
        return this.list.map(contributionOf);
    }

    public recordLoaded(classes: readonly ContributedClass[]): void {
        for (const Class of classes) this.loaded.add(Class);
    }

    // each plugin's contributed classes that every registry skipped, by attach key
    public get unloadedContributions(): ReadonlyMap<string, readonly string[]> {
        const unloaded = new Map<string, string[]>();
        for (const { key, classes } of this.contributions) {
            const names = classes.filter((Class) => !this.loaded.has(Class)).map(({ name }) => name);
            if (names.length > 0) unloaded.set(key, names);
        }
        return unloaded;
    }

    public add(attachment: Attachment): void {
        this.assertSingleCopy(attachment);
        this.assertClaimable(attachment);
        this.assertContributable(attachment);
        this.claim(attachment);
        this.contribute(attachment);
        this.list.push(attachment);
        this.hooks = hooksOf(this.list);
    }

    // throws on a clash before anything changes
    public prepareReplace(old: Attachment, next: Attachment): Replacement {
        this.assertSingleCopy(next, old);
        this.assertClaimable(next, old);
        this.assertContributable(next);
        // justified: Tagged needs one cast where the checked value is made
        return { old, next } as Replacement;
    }

    public replace({ old, next }: Replacement): void {
        for (const [member, owner] of this.claimed) {
            if (owner.instance === old.instance) this.claimed.delete(member);
        }
        this.claim(next);
        this.contribute(next);
        // init, dispose and fetch run in list order
        this.list[this.list.indexOf(old)] = next;
        this.hooks = hooksOf(this.list);
    }

    // two copies of one plugin would add the same members, commands, and routes twice
    private assertSingleCopy({ key, instance }: Attachment, replaced?: Attachment): void {
        const shared = sharedByCopies(instance);
        if (!shared) return;
        const copy = this.list.find(
            (attached) => attached !== replaced && attached.instance.constructor === instance.constructor
        );
        if (!copy) return;
        throw new SeedcordTypeError(SeedcordErrorCode.CorePluginAttachedTwice, [
            instance.constructor.name,
            copy.key,
            key,
            shared
        ]);
    }

    private assertContributable(attachment: Attachment): void {
        for (const Class of attachment.instance.contributes) {
            const otherKey = this.contributors.get(Class);
            if (otherKey === undefined || otherKey === attachment.key) continue;
            const other = this.attachedAt(otherKey);
            // seedcord dev can reload the other plugin without the class. the class can then move here
            if (!other.instance.contributes.includes(Class)) continue;
            throw new SeedcordTypeError(SeedcordErrorCode.CoreDuplicateName, [
                'contributed class',
                Class.name,
                [labelOf(other), labelOf(attachment)]
            ]);
        }
    }

    private contribute(attachment: Attachment): void {
        for (const Class of attachment.instance.contributes) this.contributors.set(Class, attachment.key);
    }

    // replaced's own members don't count as a clash
    private assertClaimable(attachment: Attachment, replaced?: Attachment): void {
        const plugin = labelOf(attachment);
        for (const member of Object.keys(attachment.instance.dispatchMembers ?? {})) {
            this.assertFree(member, plugin, replaced?.instance);
        }
    }

    private claim(attachment: Attachment): void {
        const { key, instance } = attachment;
        const plugin = labelOf(attachment);
        for (const [member, build] of Object.entries(instance.dispatchMembers ?? {})) {
            this.claimed.set(member, { key, plugin, instance, build });
        }
    }

    private assertFree(member: string, plugin: string, replaced?: PluginLike): void {
        if (isReservedMember(member)) {
            throw new SeedcordTypeError(SeedcordErrorCode.CorePluginMemberReserved, [member, plugin]);
        }
        const owner = this.claimed.get(member);
        if (!owner || owner.instance === replaced) return;
        throwTaken(member, owner.plugin, plugin);
    }

    // a method or getter with a member's name breaks the assign in BaseHandler
    public assertFreeOn(handler: HandlerClass): void {
        for (const [member, { plugin }] of this.claimed) {
            if (member in handler.prototype) {
                throwTaken(member, paint.sky(handler.name), plugin, 'A handler method or getter would hide the value.');
            }
        }
    }

    // a subclass field replaces a member because it runs after BaseHandler assigns them
    public assertMembersKept<Handler extends object>(handler: Handler, dispatch: DispatchContext): Handler {
        for (const [member, { plugin }] of this.claimed) {
            if (Object.is(Reflect.get(handler, member), dispatch[MemberValues][member])) {
                continue;
            }

            const handlerName = paint.sky(handler.constructor.name);
            throwTaken(member, handlerName, plugin, 'The handler field replaces the value the plugin built.');
        }
        return handler;
    }

    public async buildMembers(dispatch: DispatchContext, origin: DispatchOrigin): Promise<void> {
        const built = await Promise.all(
            this.claimed.entries().map(async ([member, { plugin, build }]) => {
                try {
                    return [member, await build(origin)] as const;
                } catch (caught) {
                    throw new SeedcordError(
                        SeedcordErrorCode.CorePluginMemberThrew,
                        [member, plugin, asError(caught).message],
                        { cause: caught }
                    );
                }
            })
        );
        dispatch[MemberValues] = Object.fromEntries(built);
    }

    public aroundDispatch<Result extends DispatchResult>(
        event: () => DispatchEvent,
        work: () => Promise<Result>,
        broken: BrokenHook<Result>
    ): Promise<Result> {
        return runAround(this.hooks.aroundDispatch, event, work, broken);
    }

    public async prepareCommands(commands: readonly RESTPostAPIApplicationCommandsJSONBody[]): Promise<void> {
        for (const { instance } of this.list) await instance.prepareCommands?.(commands);
    }

    public get answersRequests(): boolean {
        return this.list.some(({ instance }) => instance.fetch);
    }

    public async answer(request: Request): Promise<Response | undefined> {
        for (const attachment of this.list) {
            const response = await answerFrom(attachment.instance, request);
            if (response) return response;
            // getReader() locks the body without setting bodyUsed
            if (request.bodyUsed || request.body?.locked) {
                throw new SeedcordError(SeedcordErrorCode.CorePluginFetchReadBody, [
                    labelOf(attachment),
                    requestPath(request.url)
                ]);
            }
        }
        return undefined;
    }
}
