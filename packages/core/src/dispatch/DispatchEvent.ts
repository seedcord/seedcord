import type { DispatchContext } from './DispatchContext';
import type { Except } from 'type-fest';

/**
 * What a plugin's `aroundDispatch` hook receives for one dispatch.
 */
export interface DispatchEvent {
    /** The part of the dispatch that `next()` runs. */
    readonly phase: 'dispatch';
    /** The class name of the handler that runs, like `BanCommand`. */
    readonly handler: string;
    /** The dispatch's context, for the hook to read. A plugin hands values to handlers through `dispatchMembers`. */
    readonly dispatch: Except<DispatchContext, 'set'>;
}
