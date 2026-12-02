import type { DispatchContext } from './DispatchContext';
import type { Except } from 'type-fest';

/**
 * What a plugin's `aroundDispatch` hook receives. The hook runs once around the whole dispatch, then again
 * inside it for each step.
 */
export interface DispatchEvent {
    /**
     * The step that `next()` runs. `dispatch` wraps all the others. `members` runs the plugins'
     * `dispatchMembers` functions, `middleware` runs the middleware chain, `gates` runs the handler's gates,
     * and `handler` runs the handler's `execute()`.
     *
     * Autocomplete skips `middleware` and `gates` because Discord gives it no reply to send a refusal through.
     * A gateway event runs `handler` once for each of its handlers. Each of those calls runs that handler's
     * gates too.
     */
    readonly phase: 'dispatch' | 'members' | 'middleware' | 'gates' | 'handler';
    /**
     * The class name of the handler that runs, like `BanCommand`. A gateway event runs several handlers, so
     * only its `handler` calls get a name. Its other calls get `null`.
     */
    readonly handler: string | null;
    /** The dispatch's context, for the hook to read. A plugin hands values to handlers through `dispatchMembers`. */
    readonly dispatch: Except<DispatchContext, 'set'>;
}
