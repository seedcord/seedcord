import { asError } from '@seedcord/utils/internal';

import { lazyLogger } from '#src/miscellaneous/lazyLogger';
import { logUnknownFault } from '#src/notices/logUnknownFault';
import { PublishDefault } from '#subscribers/publishDefault';

import type { CoreBase } from '#interfaces/CoreBase';

const logger = lazyLogger('Faults', { channel: 'errors' });

// for a throw outside any dispatch, like a process-level rejection or a rejected waitUntil() promise
export function reportUnknownFault(core: CoreBase, caught: unknown, origin: string): void {
    const error = asError(caught);
    const uuid = crypto.randomUUID();
    logUnknownFault(logger(), uuid, error, core.config.errors);
    core.bus[PublishDefault]('unknownException', { uuid, dispatchId: null, error, origin });
}
