import { setImmediate as nextTurn } from 'node:timers/promises';

import { describe, expect, it } from 'vite-plus/test';

import { GitHubApi } from '#src/lib/GitHubApi';

const ok = (payload: unknown): Response => Response.json(payload);

function recorder(...responses: Response[]): { calls: Request[]; fetcher: typeof fetch } {
    const calls: Request[] = [];
    const fetcher: typeof fetch = (url, init) => {
        const request = new Request(url, init);
        calls.push(request);
        const response = responses.shift();
        if (!response) throw new Error(`Unexpected GitHub request: ${request.method} ${request.url}`);
        return Promise.resolve(response);
    };
    return { calls, fetcher };
}

describe('GitHubApi', () => {
    it('refuses a repo without an owner', () => {
        expect(() => new GitHubApi('repo')).toThrow('GitHubApi needs an "owner/repo", got "repo"');
    });

    it('decodes file contents', async () => {
        const { fetcher } = recorder(ok({ type: 'file', content: Buffer.from('hello').toString('base64') }));

        await expect(new GitHubApi('owner/repo', 'token', fetcher).fileContents('a.md', 'next')).resolves.toBe('hello');
    });

    it('refuses a directory where a file was expected', async () => {
        const { fetcher } = recorder(ok([]));

        await expect(new GitHubApi('owner/repo', 'token', fetcher).fileContents('docs', 'next')).rejects.toThrow(
            "docs at next isn't a file"
        );
    });
});

describe('GitHubApi contributors', () => {
    it.each([
        { user: { login: 'alice', type: 'User' }, expected: 'alice' },
        { user: { login: 'automation[bot]', type: 'Bot' }, expected: undefined }
    ])('reads the PR author for $user.type accounts', async ({ user, expected }) => {
        const { fetcher } = recorder(ok({ user }));

        await expect(new GitHubApi('owner/repo', 'token', fetcher).pullRequestAuthor(311)).resolves.toBe(expected);
    });

    it('keeps human commit authors in order and excludes bots and unmatched accounts', async () => {
        const { fetcher } = recorder(
            ok([
                { author: { login: 'alice', type: 'User' } },
                { author: { login: 'automation[bot]', type: 'Bot' } },
                { author: null },
                { author: { login: 'bob', type: 'User' } },
                { author: { login: 'alice', type: 'User' } }
            ])
        );

        await expect(new GitHubApi('owner/repo', 'token', fetcher).pullRequestCommitAuthors(311)).resolves.toEqual([
            'alice',
            'bob',
            'alice'
        ]);
    });
});

describe('GitHubApi commit lookups', () => {
    it('sends only a few commit lookups at a time', async () => {
        let running = 0;
        let busiest = 0;
        const fetcher: typeof fetch = async () => {
            running += 1;
            busiest = Math.max(busiest, running);
            await nextTurn();
            running -= 1;
            return ok([{ author: { login: 'alice', type: 'User' } }]);
        };
        const api = new GitHubApi('owner/repo', 'token', fetcher);
        const pulls = Array.from({ length: 40 }, (_, index) => index + 1);

        const authors = await Promise.all(pulls.map((pull) => api.pullRequestCommitAuthors(pull)));

        expect(authors).toEqual(pulls.map(() => ['alice']));
        expect(busiest).toBeLessThan(10);
    });
});

describe('GitHubApi review requests', () => {
    it('excludes the author, already requested reviewers, and past reviewers regardless of casing', async () => {
        const { calls, fetcher } = recorder(
            ok({
                state: 'open',
                draft: false,
                user: { login: 'Author' },
                requested_reviewers: [{ login: 'Requested' }]
            }),
            ok([{ user: null }, { user: { login: 'Reviewed' } }]),
            ok({})
        );
        const api = new GitHubApi('owner/repo', 'token', fetcher);

        await api.requestMissingReviews(311, ['author', 'requested', 'reviewed', 'New']);

        expect(calls.at(-1)).toMatchObject({
            url: 'https://api.github.com/repos/owner/repo/pulls/311/requested_reviewers',
            method: 'POST'
        });
        expect(await calls.at(-1)?.json()).toEqual({ reviewers: ['New'] });
    });

    it.each([
        { state: 'open', draft: true },
        { state: 'closed', draft: false }
    ])('skips a $state pull request with draft=$draft', async (pull) => {
        const { calls, fetcher } = recorder(ok(pull));

        await new GitHubApi('owner/repo', 'token', fetcher).requestMissingReviews(311, ['reviewer']);

        expect(calls).toHaveLength(1);
    });

    it('does not send a request when all candidates have already reviewed', async () => {
        const { calls, fetcher } = recorder(
            ok({ state: 'open', draft: false, user: { login: 'author' }, requested_reviewers: [] }),
            ok([{ user: { login: 'reviewer' } }])
        );

        await new GitHubApi('owner/repo', 'token', fetcher).requestMissingReviews(311, ['reviewer']);

        expect(calls.map(({ method }) => method)).toEqual(['GET', 'GET']);
    });
});

describe('GitHubApi releases', () => {
    const release = {
        tag: 'release-2026.12.20',
        target: 'abc123',
        title: 'December 20, 2026',
        body: 'notes'
    };
    const missing = (): Response => Response.json({ message: 'Not Found' }, { status: 404 });

    it("creates the release and its tag when the tag doesn't have a release yet", async () => {
        const { calls, fetcher } = recorder(missing(), ok({}));

        await new GitHubApi('owner/repo', 'token', fetcher).publishRelease(release);

        expect(calls.at(-1)).toMatchObject({ url: 'https://api.github.com/repos/owner/repo/releases', method: 'POST' });
        expect(await calls.at(-1)?.json()).toEqual({
            tag_name: 'release-2026.12.20',
            target_commitish: 'abc123',
            name: 'December 20, 2026',
            body: 'notes'
        });
    });

    it('passes a rerun that finds its release already published on the same commit', async () => {
        const { calls, fetcher } = recorder(ok({ target_commitish: 'abc123' }));

        await new GitHubApi('owner/repo', 'token', fetcher).publishRelease(release);

        expect(calls).toHaveLength(1);
    });

    it('refuses a tag whose published release is on another commit', async () => {
        const { fetcher } = recorder(ok({ target_commitish: 'def456' }));

        await expect(new GitHubApi('owner/repo', 'token', fetcher).publishRelease(release)).rejects.toThrow(
            'release-2026.12.20 already has a release on def456. Delete it, then rerun the job to release abc123.'
        );
    });
});
