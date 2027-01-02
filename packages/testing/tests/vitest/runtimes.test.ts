import { execFileSync } from 'node:child_process';
import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { readTestProject } from 'seedcord/internal';
import { expect, test } from 'vitest';

import { edgeRuntime, nodeRuntime } from '#src/vitest/runtimes';

const EDGE_BOT = path.join(import.meta.dirname, '../bots/edge');
const GATEWAY_BOT = path.join(import.meta.dirname, '../bots/gateway');

test("a worker process doesn't load .env", async () => {
    const { config } = nodeRuntime(await readTestProject(GATEWAY_BOT));
    using folder = mkdtempDisposableSync(path.join(tmpdir(), 'seedcord-env-'));
    writeFileSync(path.join(folder.path, '.env'), 'DATABASE_URL=real');

    const args = [...(config.test?.execArgv ?? []), '--print', 'process.env.DATABASE_URL'];
    const printed = execFileSync(process.execPath, args, { cwd: folder.path, env: {}, encoding: 'utf8' });
    expect(printed.trim()).toBe('undefined');
});

// Cloudflare's config loader doesn't run on Bun
test.skipIf('Bun' in globalThis)('a Worker only gets the variables that its config declares', async () => {
    const { target } = await readTestProject(EDGE_BOT);
    if (target.kind !== 'edge') throw new Error('the edge bot has no cloudflare.config.ts');

    await expect(edgeRuntime(target, { DISCORD_BOT_TOKEN: 'a' })).resolves.toHaveProperty('plugins');
    await expect(edgeRuntime(target, { DISCORD_BOT_TOKEN: 'a', LOG_CHANNEL: 'b', API_URL: 'c' })).rejects.toThrow(
        /LOG_CHANNEL.*API_URL.*bindings\.secret\(\)/
    );
});
