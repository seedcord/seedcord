import { TUNNEL_CHECK_REQUEST } from '@seedcord/core/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

const POLL_INTERVAL_MS = 250;
const BUDGET_MS = 60 * 1000;

export const PROBE_SECONDS = BUDGET_MS / 1000;

export interface ProbeDeps {
    fetch: (url: string, init?: RequestInit) => Promise<Response>;
    wait: (ms: number) => Promise<void>;
}

export async function awaitReachable(url: string, deps: ProbeDeps, signal: AbortSignal): Promise<boolean> {
    // one budget shared by every request. a slow answer still gets the time left in it
    const budget = AbortSignal.any([signal, AbortSignal.timeout(BUDGET_MS)]);

    for (let attempt = 0; attempt < BUDGET_MS / POLL_INTERVAL_MS; attempt++) {
        try {
            const response = await deps.fetch(url, { ...TUNNEL_CHECK_REQUEST, signal: budget });
            // any other status means that the tunnel doesn't reach the bot yet
            if (response.status === HttpStatus.Unauthorized) return true;
        } catch {
            signal.throwIfAborted();
        }
        await deps.wait(POLL_INTERVAL_MS);
    }

    return false;
}
