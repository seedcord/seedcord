import { AsyncLocalStorage } from 'node:async_hooks';

import { context, ROOT_CONTEXT } from '@opentelemetry/api';
import { Envapter, PortableSource } from 'envapt';
import { describe, expect, it, vi } from 'vite-plus/test';

import { Otel } from '#src/edge/Otel';
import { edgeRequest, TestHost } from '#tests/utils/host';

import type { ContextManager } from '@opentelemetry/api';

const COLLECTOR = 'https://collector.test';

// the edge Seedcord binds the Worker's env. these tests don't build one
Envapter.useSource(new PortableSource({}));

// the URLs the exporters post to, in order
function collectExports(): { readonly urls: string[] } & Disposable {
    const urls: string[] = [];
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
        urls.push(new Request(input).url);
        return Promise.resolve(new Response(null, { status: 200 }));
    });
    return { urls, [Symbol.dispose]: () => spy.mockRestore() };
}

async function startOtel(): Promise<{ readonly host: TestHost<'http', 'edge'> } & AsyncDisposable> {
    const host = new TestHost('http', 'edge', 'https://discord.test/api');
    const { otel } = host.attach('otel', Otel, { endpoint: COLLECTOR });
    await otel.init();
    return { host, [Symbol.asyncDispose]: () => otel.dispose() };
}

describe('the edge build in workerd', () => {
    it('exports a dispatch before the request closes', async () => {
        using exports = collectExports();
        await using bot = await startOtel();

        await edgeRequest(bot.host);

        expect(exports.urls).toContain(`${COLLECTOR}/v1/traces`);
    });

    // workerd doesn't have disable(). only the spy shows a call because the vitest pool patches it to return early
    it("never calls AsyncLocalStorage.disable(), with its own context manager or another SDK's", async () => {
        const disable = vi.spyOn(AsyncLocalStorage.prototype, 'disable');
        using _disable = { [Symbol.dispose]: () => disable.mockRestore() };

        const alone = await startOtel();
        await alone[Symbol.asyncDispose]();

        const other: ContextManager = {
            active: () => ROOT_CONTEXT,
            with: (_context, run, thisArg, ...args) => run.call(thisArg, ...args),
            bind: (_context, target) => target,
            enable() {
                return this;
            },
            disable() {
                return this;
            }
        };
        context.setGlobalContextManager(other);
        using _other = { [Symbol.dispose]: () => context.disable() };

        const beside = await startOtel();
        await beside[Symbol.asyncDispose]();

        expect(disable).not.toHaveBeenCalled();
    });
});
