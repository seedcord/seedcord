import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, it } from 'vite-plus/test';

import { CloudflareApi } from '#src/lib/CloudflareApi';
import { GitHubApi } from '#src/lib/GitHubApi';
import { PreviewCleanup } from '#src/preview/PreviewCleanup';
import { PreviewSite } from '#src/preview/PreviewSite';

import type { HttpFetch } from '#src/lib/CloudflareApi';

// only deployment 1 belongs to pr 7. The cleanup has to leave 2 and 3 alone
const STATUSES: Record<string, object[]> = {
    '1': [{ environment_url: 'https://pr7.seedcord.org/guide/' }],
    '2': [{ environment_url: 'https://pr8.seedcord.org/' }],
    '3': []
};

function cleanupFor(workerStatus: number): { calls: string[]; cleanup: PreviewCleanup } {
    const calls: string[] = [];

    const github: typeof fetch = (input, init) => {
        const request = new Request(input, init);
        const { pathname } = new URL(request.url);
        calls.push(`${request.method} ${pathname}`);
        const statuses = /\/deployments\/(\d+)\/statuses$/.exec(pathname);
        if (request.method === 'GET' && statuses) return Promise.resolve(Response.json(STATUSES[statuses[1] ?? '']));
        if (request.method === 'GET') return Promise.resolve(Response.json([{ id: 1 }, { id: 2 }, { id: 3 }]));
        if (request.method === 'DELETE') return Promise.resolve(new Response(null, { status: HttpStatus.NoContent }));
        return Promise.resolve(Response.json({}, { status: HttpStatus.Created }));
    };

    const cloudflare: HttpFetch = (url, init) => {
        calls.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`);
        return Promise.resolve({
            ok: workerStatus === HttpStatus.Ok,
            status: workerStatus,
            json: () => Promise.resolve({ success: workerStatus === HttpStatus.Ok, errors: [{ code: workerStatus }] })
        });
    };

    const cleanup = new PreviewCleanup(
        new GitHubApi('owner/repo', 'token', github),
        new CloudflareApi('token', cloudflare),
        'account',
        new PreviewSite(7)
    );
    return { calls, cleanup };
}

describe('PreviewCleanup', () => {
    it("deletes every app's worker and only this pull request's deployments", async () => {
        const { calls, cleanup } = cleanupFor(HttpStatus.Ok);

        await cleanup.run();

        expect(calls.filter((call) => !call.startsWith('GET'))).toEqual([
            'DELETE /client/v4/accounts/account/workers/scripts/seedcord-home-pr7',
            'DELETE /client/v4/accounts/account/workers/scripts/seedcord-guide-pr7',
            'POST /repos/owner/repo/deployments/1/statuses',
            'DELETE /repos/owner/repo/deployments/1'
        ]);
    });

    it('passes when an earlier run already deleted the workers', async () => {
        const { cleanup } = cleanupFor(HttpStatus.NotFound);

        await expect(cleanup.run()).resolves.toBeUndefined();
    });

    it('stops on any other cloudflare failure', async () => {
        const { cleanup } = cleanupFor(HttpStatus.Forbidden);

        await expect(cleanup.run()).rejects.toThrow('Cloudflare deleting seedcord-home-pr7 failed (HTTP 403)');
    });
});
