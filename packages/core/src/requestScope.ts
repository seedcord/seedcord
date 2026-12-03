import { AsyncLocalStorage } from 'node:async_hooks';

import { Logger } from '@seedcord/logger';

interface RequestContext {
    waitUntil(work: Promise<unknown>): void;
}

// InFlight.admit and the edge Seedcord.fetch run their work inside this
export const requestScope = new AsyncLocalStorage<RequestContext>();

let reportRejection = (caught: unknown): void => {
    new Logger('Faults', { channel: 'errors' }).error('work passed to waitUntil() rejected', caught);
};

// PluginHost points this at the bus. a rejection before any host exists only gets logged
export function reportWaitUntilRejections(report: (caught: unknown) => void): void {
    reportRejection = report;
}

/**
 * Keeps the current request open until `work` settles, even after seedcord has sent the reply. Without it,
 * Cloudflare Workers ends the request and stops the work. On node, a graceful shutdown waits for it within the
 * drain window.
 *
 * A rejection doesn't reach the process. seedcord publishes it as `unknownException` with the origin
 * `waitUntil`.
 *
 * It keeps a request open when you call it from a handler, a subscriber, or a plugin's `fetch`. Called from a
 * timer in `ready()`, it doesn't extend anything, but it still reports a rejection.
 *
 * @example
 * ```ts
 * import { waitUntil } from '@seedcord/http';
 *
 * // answer Discord now and save the result after
 * waitUntil(this.core.db.saveVote(vote));
 * await this.reply('Vote counted');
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
