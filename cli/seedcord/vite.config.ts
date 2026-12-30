import { createTsdownConfig } from '@seedcord/tsdown-config';
import { createViteConfig } from '@seedcord/vite-config';

// each of these runs a real build or boots workerd. either one takes well past 10s on a busy windows runner
const BUILD_TESTS = ['tests/commands/build/**/*.test.ts', 'tests/dev/EdgeDevRuntime.*.test.ts'];
const BUILD_TIMEOUT_MS = 2 * 60 * 1000;

export default createViteConfig(import.meta.url, {
    test: {
        globals: true,
        projects: [
            { extends: true, test: { name: 'unit', exclude: BUILD_TESTS } },
            {
                extends: true,
                test: {
                    name: 'builds',
                    include: BUILD_TESTS,
                    testTimeout: BUILD_TIMEOUT_MS,
                    hookTimeout: BUILD_TIMEOUT_MS
                }
            }
        ]
    },
    pack: createTsdownConfig({
        entry: ['src/index.ts', 'src/workerd.index.ts', 'src/internal.index.ts', 'src/cli.ts'],
        deps: {
            alwaysBundle: [
                '@seedcord/brand',
                '@seedcord/cli-prompts',
                /^@seedcord\/cli-templates/,
                '@seedcord/docs-search',
                /^@seedcord\/ui/
            ]
        }
    })
});
