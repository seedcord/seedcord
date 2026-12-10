import type { PluginLike } from './Plugin';
import type { Except } from 'type-fest';

export type AroundHookName = 'aroundDispatch' | 'aroundRequest' | 'aroundRest' | 'aroundKv' | 'aroundWork';

export type SeedcordOnlyMember =
    | 'init'
    | 'ready'
    | 'dispose'
    | 'fetch'
    | 'codegen'
    | 'onHmr'
    | 'dispatchMembers'
    | 'contributes'
    | 'prepareCommands'
    | AroundHookName;

/**
 * The type of a plugin on `this.core.<key>`, without the members that only seedcord calls.
 * `seedcord codegen` writes this type into `Core`. For a group, it applies to each plugin in the group.
 */
export type AttachedPlugin<Value> = Value extends PluginLike
    ? Except<Value, SeedcordOnlyMember>
    : { [Key in keyof Value]: AttachedPlugin<Value[Key]> };
