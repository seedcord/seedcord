import { asError } from '@seedcord/utils/internal';

import { outcomeFor } from './outcomeFor';

import type { DispatchResult } from './dispatchResult';
import type { Logger } from '@seedcord/logger';
import type { ExcludeStrict, Promisable } from 'type-fest';

export interface Afterable<Result> {
    after?(result: Result): Promisable<void>;
}

export type DispatchFailure = ExcludeStrict<DispatchResult, { readonly outcome: 'handled' }>;

/** @internal */
export function resultFor(caught: unknown): DispatchFailure {
    return { outcome: outcomeFor(caught), caught };
}

/**
 * Calls `after()` on each middleware that ran, newest first. A throw inside one is logged. Every
 * remaining middleware still gets its call.
 *
 * @internal
 */
export async function runAfter<Result>(
    ran: readonly Afterable<Result>[],
    result: Result,
    logger: Logger
): Promise<void> {
    for (let index = ran.length - 1; index >= 0; index--) {
        const middleware = ran[index];
        try {
            await middleware?.after?.(result);
        } catch (caught) {
            logger.error(`${middleware?.constructor.name ?? 'A middleware'} threw from after()`, asError(caught));
        }
    }
}
