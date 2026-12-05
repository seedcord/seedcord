import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import { describe, expect, it } from 'vite-plus/test';

import { printResolvedConfig } from '#core/output/printResolvedConfig';
import { realPath } from '#core/project/realPath';
import { resolvedConfigOf } from '#tests/resolvedConfigOf';

import type { Steps } from '#core/output/Steps';

function recordedDetails(): { steps: Steps<string>; details: string[] } {
    const details: string[] = [];
    const steps: Steps<string> = {
        step: (_label, task) => task(),
        detail: (key, value) => details.push(`${key} ${stripVTControlCharacters(value)}`)
    };
    return { steps, details };
}

describe('printResolvedConfig', () => {
    it('lists each preload entry in order, a file by its resolved path and a package by its name', () => {
        const root = process.cwd();
        const file = realPath(join(root, 'src/instrument.ts'));
        const config = resolvedConfigOf(root, {
            target: {
                kind: 'server',
                start: undefined,
                outDir: realPath(join(root, 'dist')),
                preload: [
                    { kind: 'file', path: file },
                    { kind: 'package', specifier: '@acme/tracing/register' }
                ]
            }
        });
        const { steps, details } = recordedDetails();

        printResolvedConfig(steps, config);

        expect(details.filter((line) => line.startsWith('preload'))).toEqual([
            expect.stringContaining('instrument.ts'),
            'preload @acme/tracing/register'
        ]);
    });
});
