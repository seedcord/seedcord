import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { Logger } from '@seedcord/logger';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { Envapter, PortableSource } from 'envapt';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { clearBakedIds, registerBakedIds } from '#tests/helpers/bakedIds';
import { createSigner, nowSeconds, signedRequest } from '#tests/helpers/ed25519';
import { EdgeBot, edgeConfig, signedEnv } from '#tests/helpers/edgeBot';
import { VALID_TOKEN } from '#tests/helpers/fixtures';
import { capturingCtx } from '#tests/helpers/interactions';

import type { Signer } from '#tests/helpers/ed25519';

interface ReadyBot extends Disposable {
    signer: Signer;
    handle(request: Request): Promise<Response>;
}

async function readySeedcord(): Promise<ReadyBot> {
    const stack = new DisposableStack();
    const signer = stack.use(await signedEnv());
    const seedcord = stack.use(new EdgeBot(edgeConfig()));
    return {
        signer,
        handle: (request) => seedcord.fetch(request, undefined, capturingCtx()),
        [Symbol.dispose]: () => stack.dispose()
    };
}

// the edge Seedcord reads the env and the baked ids on its first POST
async function firstRequestError(): Promise<unknown> {
    using seedcord = new EdgeBot(edgeConfig());
    return await seedcord
        .fetch(new Request('https://bot.example/interactions', { method: 'POST' }), undefined, capturingCtx())
        .then(
            () => expect.unreachable('the first request should throw'),
            (caught: unknown) => caught
        );
}

const ping = '{"type":1}';
// a type resolve() does not recognize, the one payload class the engine acks without dispatching
const unrecognized = '{"type":99}';

describe('engine request logging', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('explains why each request got its status', async () => {
        const trace = vi.spyOn(Logger.prototype, 'trace').mockReturnValue(undefined);
        using bot = await readySeedcord();

        await bot.handle(new Request('https://bot.example/interactions', { method: 'POST' }));

        expect(trace.mock.calls.find(([message]) => message.includes('unsigned'))?.[0]).toContain('unsigned');
    });
});

describe('the interactions engine', () => {
    it('answers a signed PING with an in-body PONG', async () => {
        using bot = await readySeedcord();

        const response = await bot.handle(await signedRequest(bot.signer, ping));

        expect(response.status).toBe(HttpStatus.Ok);
        await expect(response.json()).resolves.toEqual({ type: 1 });
    });

    // discord resends the same signed ping while verifying an endpoint, and a 401 reads as a broken endpoint
    it('answers a resent PING instead of rejecting it as a replay', async () => {
        using bot = await readySeedcord();
        const signed = await signedRequest(bot.signer, ping);

        await bot.handle(signed.clone());
        const resent = await bot.handle(signed);

        expect(resent.status).toBe(HttpStatus.Ok);
        await expect(resent.json()).resolves.toEqual({ type: 1 });
    });

    it('acks an unrecognized interaction shape with an empty 202', async () => {
        using bot = await readySeedcord();

        const response = await bot.handle(await signedRequest(bot.signer, unrecognized));

        expect(response.status).toBe(HttpStatus.Accepted);
        await expect(response.text()).resolves.toBe('');
    });

    it('ignores the request path', async () => {
        using bot = await readySeedcord();

        const response = await bot.handle(await signedRequest(bot.signer, ping, { path: '/some/other/route' }));

        expect(response.status).toBe(HttpStatus.Ok);
    });

    it('rejects a signature from another key with 401', async () => {
        using bot = await readySeedcord();
        const impostor = await createSigner();

        const response = await bot.handle(await signedRequest(impostor, ping));

        expect(response.status).toBe(HttpStatus.Unauthorized);
    });

    it('rejects missing signature headers with 401', async () => {
        using bot = await readySeedcord();

        const response = await bot.handle(
            new Request('https://bot.example/interactions', { method: 'POST', body: ping })
        );

        expect(response.status).toBe(HttpStatus.Unauthorized);
    });

    it.each([
        ['timestamp', { 'x-signature-ed25519': 'ab'.repeat(64) }],
        ['signature', { 'x-signature-timestamp': '1752350000' }]
    ])('rejects a request missing the %s header with 401', async (_label, headers) => {
        using bot = await readySeedcord();

        const response = await bot.handle(
            new Request('https://bot.example/interactions', { method: 'POST', headers, body: ping })
        );

        expect(response.status).toBe(HttpStatus.Unauthorized);
    });

    it('rejects a stale timestamp with 401', async () => {
        using bot = await readySeedcord();
        const stale = String(nowSeconds() - 301);

        const response = await bot.handle(await signedRequest(bot.signer, ping, { timestamp: stale }));

        expect(response.status).toBe(HttpStatus.Unauthorized);
    });

    it('rejects an exact replay with 401', async () => {
        using bot = await readySeedcord();
        const timestamp = String(nowSeconds());

        const first = await bot.handle(await signedRequest(bot.signer, unrecognized, { timestamp }));
        const second = await bot.handle(await signedRequest(bot.signer, unrecognized, { timestamp }));

        expect(first.status).toBe(HttpStatus.Accepted);
        expect(second.status).toBe(HttpStatus.Unauthorized);
    });

    it('rejects a signed but malformed JSON body with 400', async () => {
        using bot = await readySeedcord();

        const response = await bot.handle(await signedRequest(bot.signer, 'not json'));

        expect(response.status).toBe(HttpStatus.BadRequest);
    });

    it('rejects a signed payload without an interaction type with 400', async () => {
        using bot = await readySeedcord();

        const response = await bot.handle(await signedRequest(bot.signer, '{"hello":"world"}'));

        expect(response.status).toBe(HttpStatus.BadRequest);
    });

    it('answers a non-POST method with 404', async () => {
        using bot = await readySeedcord();

        const response = await bot.handle(new Request('https://bot.example/interactions'));

        expect(response.status).toBe(HttpStatus.NotFound);
    });

    it('throws CoreEdgeUnbuilt when the worker is missing ids from seedcord build', async () => {
        Envapter.useSource(new PortableSource({ DISCORD_BOT_TOKEN: VALID_TOKEN }));
        clearBakedIds();

        const error = await firstRequestError();

        expect(isSeedcordError(error, 'SeedcordError', SeedcordErrorCode.CoreEdgeUnbuilt)).toBe(true);
    });

    it('throws ConfigMissingEnv when the bot token env var is unset', async () => {
        Envapter.useSource(new PortableSource({}));
        using _ids = registerBakedIds({ publicKey: 'ab'.repeat(32) });

        const error = await firstRequestError();

        expect(isSeedcordError(error, 'SeedcordError', SeedcordErrorCode.ConfigMissingEnv)).toBe(true);
    });
});
