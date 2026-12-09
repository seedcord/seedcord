import { AsyncLocalStorage } from 'node:async_hooks';

import { SeedcordErrorCode } from '@seedcord/errors';
import { HostPlugins } from '@seedcord/types/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { describe, expect, it } from 'vite-plus/test';

import { answerRequest, SIGNATURE_HEADER, TIMESTAMP_HEADER } from '#src/answerRequest';
import { Plugin } from '#src/plugin/Plugin';
import { TestPluginHost } from '#tests/utils/TestPluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { RequestEvent, RequestResponse } from '#src/RequestEvent';

const trace = new AsyncLocalStorage<string>();

interface Seen {
    readonly requests: string[];
    readonly statuses: number[];
    readonly stores: (string | undefined)[];
}

function tracing(seen: Seen): new (host: CoreBase) => Plugin {
    return class extends Plugin {
        public override async aroundRequest(event: RequestEvent, next: () => Promise<RequestResponse>): Promise<void> {
            seen.requests.push(`${event.request.method} ${new URL(event.request.url).pathname}`);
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

const SIGNED = { [SIGNATURE_HEADER]: 'ab', [TIMESTAMP_HEADER]: '1' };

describe('answerRequest', () => {
    it("runs the plugins before an http bot's interactions engine", async () => {
        const seen: string[] = [];
        const host = new TestPluginHost('http');
        host.attach(
            'passes',
            class extends Plugin {
                public override fetch(): undefined {
                    seen.push('plugins');
                    return undefined;
                }
            }
        );
        const interactions = (): Promise<Response> => {
            seen.push('interactions');
            return Promise.resolve(new Response(null, { status: HttpStatus.Accepted }));
        };

        const response = await answerRequest(host[HostPlugins], new Request('https://bot.test/other'), interactions);

        expect(response.status).toBe(HttpStatus.Accepted);
        expect(seen).toEqual(['plugins', 'interactions']);
    });

    it.each([
        ['an interaction to the interactions before any plugin', SIGNED, { type: 1, token: 't' }, ['interactions']],
        ['a webhook event to the plugins', SIGNED, { version: 1, type: 0 }, ['plugins']],
        [
            'a request with one of the two headers to the plugins',
            { [SIGNATURE_HEADER]: 'ab' },
            { type: 1, token: 't' },
            ['plugins']
        ]
    ])('sends %s', async (_case, headers, body, order) => {
        const seen: string[] = [];
        const host = new TestPluginHost('http');
        host.attach(
            'answers',
            class extends Plugin {
                public override fetch(): Response {
                    seen.push('plugins');
                    return new Response('plugin');
                }
            }
        );
        const interactions = (): Promise<Response> => {
            seen.push('interactions');
            return Promise.resolve(new Response(null, { status: HttpStatus.Accepted }));
        };
        const request = new Request('https://bot.test/', { method: 'POST', headers, body: JSON.stringify(body) });

        await answerRequest(host[HostPlugins], request, interactions);

        expect(seen).toEqual(order);
    });
});

describe('aroundRequest', () => {
    it("runs a plugin's route inside the hook and hands it the response", async () => {
        const host = new TestPluginHost();
        const seen: Seen = { requests: [], statuses: [], stores: [] };
        host.attach('traced', tracing(seen));
        host.attach('routes', routes(seen));

        const found = await answerRequest(host[HostPlugins], new Request('https://bot.test/status'), undefined);
        const missing = await answerRequest(host[HostPlugins], new Request('https://bot.test/nope'), undefined);

        expect([found.status, missing.status]).toEqual([HttpStatus.Ok, HttpStatus.NotFound]);
        expect(seen.requests).toEqual(['GET /status', 'GET /nope']);
        expect(seen.statuses).toEqual([HttpStatus.Ok, HttpStatus.NotFound]);
        expect(seen.stores).toEqual(['request', 'request']);
    });

    it('wraps the interactions that an http bot answers', async () => {
        const host = new TestPluginHost('http');
        const seen: Seen = { requests: [], statuses: [], stores: [] };
        host.attach('traced', tracing(seen));
        const interactions = (): Promise<Response> => {
            seen.stores.push(trace.getStore());
            return Promise.resolve(new Response(null, { status: HttpStatus.Accepted }));
        };

        await answerRequest(host[HostPlugins], new Request('https://bot.test/', { method: 'POST' }), interactions);

        expect(seen.requests).toEqual(['POST /']);
        expect(seen.stores).toEqual(['request']);
        expect(seen.statuses).toEqual([HttpStatus.Accepted]);
    });

    it("doesn't run the plugins when the hook throws before next()", async () => {
        const host = new TestPluginHost();
        const seen: Seen = { requests: [], statuses: [], stores: [] };
        host.attach(
            'broken',
            class extends Plugin {
                public override aroundRequest(): Promise<void> {
                    throw new Error('tracer exploded');
                }
            }
        );
        host.attach('routes', routes(seen));

        const answered = answerRequest(host[HostPlugins], new Request('https://bot.test/status'), undefined);

        await expect(answered).rejects.toMatchObject({ code: SeedcordErrorCode.CorePluginAroundThrew });
        expect(seen.stores).toEqual([]);
    });
});
