import type { PluginLike } from './Plugin';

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
    | 'aroundDispatch'
    | 'aroundRequest'
    | 'aroundRest'
    | 'aroundKv'
    | 'aroundWork';

/**
 * The type of a plugin on `this.core.<key>`, without the members that only seedcord calls.
 * `seedcord codegen` writes this type into `Core`. For a group, it applies to each plugin in the group.
 */
export type AttachedPlugin<Value> = Value extends PluginLike
    ? Omit<Value, SeedcordOnlyMember>
    : { [Key in keyof Value]: AttachedPlugin<Value[Key]> };
