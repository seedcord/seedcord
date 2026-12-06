import { Miniflare } from 'miniflare';

import type { D1Database } from '@cloudflare/workers-types';

// a real D1 because a fake binding wouldn't run D1Driver's conditional SQL
export async function localD1(): Promise<{ database: D1Database } & AsyncDisposable> {
    const miniflare = new Miniflare({
        workers: [
            {
                config: {
                    name: 'kv',
                    compatibilityDate: '2026-08-04',
                    manifest: {
                        mainModule: 'index.js',
                        modules: { 'index.js': { type: 'esm', contents: 'export default {}' } }
                    },
                    env: { DB: { type: 'd1', id: 'kv' } }
                }
            }
        ]
    });
    return {
        database: await miniflare.getD1Database('DB'),
        [Symbol.asyncDispose]: async () => miniflare.dispose()
    };
}
