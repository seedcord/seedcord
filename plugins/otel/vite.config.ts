import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { createTsdownConfig } from '@seedcord/tsdown-config';
import { aliasFromTsconfig, createViteConfig } from '@seedcord/vite-config';

export default createViteConfig(import.meta.url, {
    test: {
        coverage: {
            // the workers pool rejects the v8 provider the shared config sets
            provider: 'istanbul'
        },
        projects: [
            {
                // real workerd, with cloudflare's node compat on like a deployed edge bot
                plugins: [cloudflareTest({ miniflare: { compatibilityDate: '2026-08-04' } })],
                resolve: { alias: aliasFromTsconfig(import.meta.url) },
                test: {
                    name: 'workerd',
                    include: ['tests/edge/**/*.test.ts'],
                    deps: {
                        optimizer: {
                            ssr: {
                                enabled: true,
                                // the pool's cjs interop resolves discord-api-types' runtime enums to undefined.
                                // pre-bundling picks the esm build, and @discordjs/builders hits the same interop at module init
                                include: ['discord-api-types/v10', '@discordjs/builders']
                            }
                        }
                    }
                }
            },
            {
                extends: true,
                test: {
                    name: 'node',
                    environment: 'node',
                    include: ['tests/**/*.test.ts'],
                    exclude: ['tests/edge/**']
                }
            }
        ]
    },
    pack: createTsdownConfig({
        entry: ['src/index.ts', 'src/workerd.index.ts', 'src/preload.ts']
    })
});
