import { AsyncLocalStorage } from 'node:async_hooks';

import { HostPlugins } from '@seedcord/types/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, it } from 'vite-plus/test';

import { answerRequest, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '#src/answerRequest';
import { Plugin } from '#src/plugin/Plugin';
import { WebhookEventSource } from '#src/receiver/WebhookEventSource';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { RequestEvent, RequestResponse } from '#src/RequestEvent';

const trace = new AsyncLocalStorage<string>();

interface Seen {
    readonly requests: string[];
    readonly statuses: number[];
    readonly stores: (string | undefined)[];
}

function seenRequests(): Seen {
    return { requests: [], statuses: [], stores: [] };
}

function tracing(seen: Seen): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        public override async aroundRequest(event: RequestEvent, next: () => Promise<RequestResponse>): Promise<void> {
            const path = new URL(event.request.url).pathname;
            seen.requests.push(`${event.request.method} ${path} ${event.discord ?? 'plugin'}`);
            const response = await trace.run('request', next);
            seen.statuses.push(response.status);
        }
    };
}

function routes(seen: Seen): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        public override fetch(request: Request): Response | undefined {
            seen.stores.push(trace.getStore());
            return new URL(request.url).pathname === '/status' ? Response.json({ ok: true }) : undefined;
        }
    };
}

describe('aroundRequest', () => {
    it("runs a plugin's route inside the hook and hands it the response", async () => {
        const host = new TestPluginHost();
        const seen = seenRequests();
        host.attach('traced', tracing(seen));
        host.attach('routes', routes(seen));

        const found = await answerRequest(new Request('https://bot.test/status'), host[HostPlugins], {});
        const missing = await answerRequest(new Request('https://bot.test/nope'), host[HostPlugins], {});

        expect([found.status, missing.status]).toEqual([HttpStatus.Ok, HttpStatus.NotFound]);
        expect(seen.requests).toEqual(['GET /status plugin', 'GET /nope plugin']);
        expect(seen.statuses).toEqual([HttpStatus.Ok, HttpStatus.NotFound]);
        expect(seen.stores).toEqual(['request', 'request']);
    });

    it('wraps the interactions and webhook events that a bot answers, and tells the hook whether each is an interaction or a webhook event', async () => {
        const host = new TestPluginHost('http');
        const seen = seenRequests();
        host.attach('traced', tracing(seen));
        const answered = (status: number) => (): Promise<Response> => {
            seen.stores.push(trace.getStore());
            return Promise.resolve(new Response(null, { status }));
        };
        const signed = (body: object): Request =>
            new Request('https://bot.test/', {
                method: 'POST',
                headers: { [SIGNATURE_HEADER]: 'aa', [TIMESTAMP_HEADER]: '1' },
                body: JSON.stringify(body)
            });
        const discord = {
            interactions: answered(HttpStatus.Accepted),
            webhookEvents: { answer: answered(HttpStatus.NoContent), source: new WebhookEventSource() }
        };

        await answerRequest(signed({ type: 1, token: 'interaction-token' }), host[HostPlugins], discord);
        await answerRequest(signed({ version: 1, application_id: '1', type: 0 }), host[HostPlugins], discord);

        expect(seen.requests).toEqual(['POST / interaction', 'POST / webhookEvent']);
        expect(seen.stores).toEqual(['request', 'request']);
        expect(seen.statuses).toEqual([HttpStatus.Accepted, HttpStatus.NoContent]);
    });
});
