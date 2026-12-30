import path from 'node:path';

import { readTestProject } from 'seedcord/internal';
import { expect, test } from 'vitest';

import { edgeRuntime } from '#src/vitest/runtimes';

const EDGE_BOT = path.join(import.meta.dirname, '../bots/edge');

// Cloudflare's config loader doesn't run on Bun
test.skipIf('Bun' in globalThis)('a Worker only gets the variables that its config declares', async () => {
    const { target } = await readTestProject(EDGE_BOT);
    if (target.kind !== 'edge') throw new Error('the edge bot has no cloudflare.config.ts');

    await expect(edgeRuntime(target, { DISCORD_BOT_TOKEN: 'a' })).resolves.toHaveProperty('plugins');
    await expect(edgeRuntime(target, { DISCORD_BOT_TOKEN: 'a', LOG_CHANNEL: 'b', API_URL: 'c' })).rejects.toThrow(
        /LOG_CHANNEL.*API_URL.*bindings\.secret\(\)/
    );
});
