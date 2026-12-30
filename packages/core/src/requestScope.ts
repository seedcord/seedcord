import { AsyncLocalStorage } from 'node:async_hooks';

import { Logger } from '@seedcord/logger';

interface RequestContext {
    waitUntil(work: Promise<unknown>): void;
    // @seedcord/testing aborts this at the end of a test because nobody will click an open prompt anymore
    readonly abandoned?: AbortSignal;
}

// InFlight.admit and the edge Seedcord.fetch run their work inside this
export const requestScope = new AsyncLocalStorage<RequestContext>();

// what waitUntil() kept open in each request, for afterRequestWork()
const pendingWork = new WeakMap<RequestContext, Set<Promise<unknown>>>();

function pendingOf(request: RequestContext): Set<Promise<unknown>> {
    let pending = pendingWork.get(request);
    if (pending === undefined) pendingWork.set(request, (pending = new Set()));
    return pending;
}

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
 * waitUntil(trackUsage('daily', this.user.id));
 * await this.reply('Claimed');
 * ```
 *
 * @param work - The promise to keep the request open for.
 */
export function waitUntil(work: Promise<unknown>): void {
    const settled = work.catch((caught: unknown) => {
        reportRejection(caught);
    });
    const request = requestScope.getStore();
    if (request === undefined) return;
    const pending = pendingOf(request);
    pending.add(settled);
    void settled.then(() => pending.delete(settled));
    request.waitUntil(settled);
}

// runs `run` once every promise passed to waitUntil() in this request settles. it also keeps the request open for `run`.
// the otel plugin flushes here on Workers because a REST call can still run after the reply
export function afterRequestWork(run: () => Promise<void>): void {
    const request = requestScope.getStore();
    if (request === undefined) {
        run().catch(reportRejection);
        return;
    }
    const pending = pendingOf(request);
    const finish = async (): Promise<void> => {
        // await before checking the size because a handler can still call waitUntil() later in this tick.
        // it loops because code that runs when a promise settles can call it again
        do await Promise.allSettled(pending);
        while (pending.size > 0);
        await run();
    };
    // skips waitUntil() so a later afterRequestWork() doesn't wait on this one
    request.waitUntil(finish().catch(reportRejection));
}
