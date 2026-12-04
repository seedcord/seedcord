import { AsyncLocalStorage } from 'node:async_hooks';

import { Logger } from '@seedcord/logger';

interface RequestContext {
    waitUntil(work: Promise<unknown>): void;
}

// InFlight.admit and the edge Seedcord.fetch run their work inside this
export const requestScope = new AsyncLocalStorage<RequestContext>();

function logRejection(caught: unknown): void {
    new Logger('Faults', { channel: 'errors' }).error('work passed to waitUntil() rejected', caught);
}

let reportRejection = logRejection;

// PluginHost points this at the bus. a rejection before any host exists only gets logged
export function reportWaitUntilRejections(report: (caught: unknown) => void): void {
    reportRejection = report;
}

// ServerHost.reset calls this so a host that shut down stops getting reports
export function logWaitUntilRejections(): void {
    reportRejection = logRejection;
}

/**
 * Keeps the current request open until `work` settles, even after seedcord has sent the reply. Without it,
 * Cloudflare Workers ends the request and stops the work. On node, a graceful shutdown waits for it within the
 * drain window.
 *
 * A rejection doesn't reach the process. seedcord publishes it as `unknownException` with the origin
 * `waitUntil`.
 *
 * A request is the interaction or event your bot is handling. `waitUntil` keeps it open when you call it from a
 * handler, a subscriber, or a plugin's `fetch`. Outside a request, like in a timer that `ready()` starts, it
 * doesn't keep anything open, but it still reports a rejection.
 *
 * @example
 * ```ts
 * import { waitUntil } from '@seedcord/http';
 *
 * // the user doesn't need to wait for the usage stat
 * waitUntil(trackUsage('daily', this.event.user.id));
 * await this.reply('Claimed');
 * ```
 *
 * @param work - The promise to keep the request open for.
 */
export function waitUntil(work: Promise<unknown>): void {
    const settled = work.catch((caught: unknown) => {
        reportRejection(caught);
    });
    requestScope.getStore()?.waitUntil(settled);
}
