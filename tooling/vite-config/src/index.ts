import { fileURLToPath } from 'node:url';

import { parseTsconfig } from 'get-tsconfig';
import { configDefaults, mergeConfig, defineConfig } from 'vite-plus';

import type { Alias, UserConfig } from 'vite-plus';

const base = defineConfig({
    // oxc reads the Next apps' jsx: preserve as the classic runtime
    oxc: { jsx: { runtime: 'automatic' } },
    test: {
        // isolating every file cost about 40% of the suite's CPU
        isolate: false,
        // on a dev machine with turbo.json's 2 tasks at once, 25% each leaves about half the cores free
        ...(!process.env.CI && { maxWorkers: '25%' }),
        // mergeConfig puts these before a package's own setupFiles
        setupFiles: [fileURLToPath(new URL('freshModules.ts', import.meta.url))],
        globalSetup: [fileURLToPath(new URL('clearScratch.ts', import.meta.url))],
        // node_modules packages that keep state between test files
        server: { deps: { inline: ['envapt', '@testing-library/react', '@cloudflare/vite-plugin'] } },
        testTimeout: 10_000,
        // tests spawn the seedcord CLI. If the developer opted in, each run would send usage data
        env: { DO_NOT_TRACK: '1' },
        passWithNoTests: true,
        exclude: [...configDefaults.exclude, '**/.claude/**'],
        coverage: {
            enabled: false,
            provider: 'v8',
            reporter: [['lcovonly', { file: 'lcov.info' }], ['html']],
            include: ['src'],
            exclude: ['**/node_modules/**', '**/dist/**', '**/*.test.ts', '**/*.spec.ts', '**/logs/**', '**/*.log']
        }
    }
});

// configUrl is expected to be the caller's import.meta.url
function tsconfigPath(configUrl: string): string {
    return fileURLToPath(new URL('tsconfig.json', configUrl));
}

export function aliasFromTsconfig(configUrl: string): Alias[] {
    // parseTsconfig because tsconfig can be jsonc
    const paths = parseTsconfig(tsconfigPath(configUrl)).compilerOptions?.paths ?? {};
    // vite takes the first alias that matches. tsc takes an exact key first, then the longest wildcard prefix
    const byMatchOrder = Object.entries(paths).toSorted(
        ([a], [b]) => wildcardPrefixLength(b) - wildcardPrefixLength(a)
    );
    return byMatchOrder.flatMap(([key, targets]) =>
        targets.slice(0, 1).map((target) => {
            // String.replace reads $ in a replacement as a pattern
            const replacement = fileURLToPath(new URL(target.replace('*', ''), configUrl)).replaceAll('$', '$$$$');
            // vite strips a string find's trailing slash only when the replacement ends in '/'. a Windows path ends in '\'
            const pattern = key.includes('*') ? RegExp.escape(key.replace('*', '')) : `${RegExp.escape(key)}$`;
            return { find: new RegExp(`^${pattern}`), replacement };
        })
    );
}

function wildcardPrefixLength(key: string): number {
    return key.includes('*') ? key.indexOf('*') : Number.MAX_SAFE_INTEGER;
}

export function createViteConfig(configUrl: string, overrides: UserConfig = {}): UserConfig {
    return mergeConfig(
        mergeConfig(
            base,
            defineConfig({
                // oxc reads compilerOptions only for files that the tsconfig includes, and tests write decorated files to the excluded tests/temp
                tsconfig: tsconfigPath(configUrl),
                resolve: { alias: aliasFromTsconfig(configUrl) }
            })
        ),
        overrides
    );
}
