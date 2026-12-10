import { MemoryDriver } from '@seedcord/core';
import { answerRequest, Kv, PluginRegistry, WebhookEventSource, WebhookReceiver } from '@seedcord/core/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, it, vi } from 'vite-plus/test';

import { awaitReachable } from '#commands/dev/tunnel/probe';

import type { ProbeDeps } from '#commands/dev/tunnel/probe';

const URL_UNDER_TEST = 'https://bot.example.com';
const RUNNING = new AbortController().signal;

function deps(fetch: ProbeDeps['fetch']): ProbeDeps {
    return { fetch, wait: () => Promise.resolve() };
}

describe('awaitReachable', () => {
    it('returns once the url answers with a 401', async () => {
        const fetch = vi
            .fn<ProbeDeps['fetch']>()
            .mockResolvedValue(new Response(null, { status: HttpStatus.Unauthorized }));

        await expect(awaitReachable(URL_UNDER_TEST, deps(fetch), RUNNING)).resolves.toBe(true);
        expect(fetch).toHaveBeenCalledExactlyOnceWith(URL_UNDER_TEST, expect.anything());
    });

    it('reaches a gateway bot that only has webhook event handlers', async () => {
        const kv = new Kv(new MemoryDriver(), (_event, work) => work(), 'seedcord');
        const receiver = new WebhookReceiver('0'.repeat(64), kv, new WebhookEventSource());
        const plugins = new PluginRegistry(() => undefined);
        const fetch = vi.fn<ProbeDeps['fetch']>((url, init) =>
            answerRequest(new Request(url, init), plugins, { webhookEvents: receiver })
        );

        await expect(awaitReachable(URL_UNDER_TEST, deps(fetch), RUNNING)).resolves.toBe(true);
    });

    it('keeps polling while the name has not resolved', async () => {
        const fetch = vi
            .fn<ProbeDeps['fetch']>()
            .mockRejectedValueOnce(new Error('ENOTFOUND'))
            .mockResolvedValueOnce(new Response(null, { status: HttpStatus.Unauthorized }));

        await awaitReachable(URL_UNDER_TEST, deps(fetch), RUNNING);

        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('keeps polling while the edge answers without reaching the bot', async () => {
        const fetch = vi
            .fn<ProbeDeps['fetch']>()
            .mockResolvedValueOnce(new Response(null, { status: HttpStatus.BadGateway }))
            .mockResolvedValueOnce(new Response(null, { status: HttpStatus.Unauthorized }));

        await awaitReachable(URL_UNDER_TEST, deps(fetch), RUNNING);

        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('reports false when nothing answers as this bot', async () => {
        const fetch = vi
            .fn<ProbeDeps['fetch']>()
            .mockResolvedValue(new Response(null, { status: HttpStatus.BadGateway }));

        await expect(awaitReachable(URL_UNDER_TEST, deps(fetch), RUNNING)).resolves.toBe(false);
    });

    it('stops polling once the attempt is aborted', async () => {
        const attempt = new AbortController();
        const fetch = vi.fn<ProbeDeps['fetch']>(() => {
            attempt.abort();
            return Promise.reject(new Error('ECONNREFUSED'));
        });

        await expect(awaitReachable(URL_UNDER_TEST, deps(fetch), attempt.signal)).rejects.toThrow();
        expect(fetch).toHaveBeenCalledOnce();
    });

    // the raw attempt signal would let a hung request outlive the whole budget
    it('gives each request the timed budget signal', async () => {
        const fetch = vi
            .fn<ProbeDeps['fetch']>()
            .mockResolvedValue(new Response(null, { status: HttpStatus.Unauthorized }));

        await awaitReachable(URL_UNDER_TEST, deps(fetch), RUNNING);

        expect(fetch.mock.calls[0]?.[1]?.signal).not.toBe(RUNNING);
    });
});
