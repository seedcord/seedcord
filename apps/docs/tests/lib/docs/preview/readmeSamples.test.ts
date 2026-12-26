import { describe, expect, it } from 'vite-plus/test';

import { readmeSamples } from '#lib/docs/preview/readmeSamples';

const fence = (lang: string, ...lines: string[]): string => [`\`\`\`${lang}`, ...lines, '```'].join('\n');

const INSTALL = ['## Installation', fence('sh', 'pnpm add @seedcord/plugin-tasks')];

const readme = (...blocks: string[]): string => ['# tasks', ...blocks].join('\n\n');

describe('readmeSamples', () => {
    it('reads the install command and the first Usage sample', () => {
        const usage = ['## Usage', 'Attach it:', fence('ts', "bot.attach('tasks', Tasks);"), fence('ts', 'later();')];

        expect(readmeSamples(readme(...INSTALL, ...usage))).toEqual({
            install: { lang: 'sh', code: 'pnpm add @seedcord/plugin-tasks' },
            usage: { lang: 'ts', code: "bot.attach('tasks', Tasks);" }
        });
    });

    it('starts the sample after its last import', () => {
        const sample = fence(
            'ts',
            '// src/bot.ts',
            "import { Seedcord } from '@seedcord/http';",
            'import {',
            '    LinkedRoles',
            "} from '@seedcord/plugin-linked-roles';",
            '',
            '// your own code',
            "import { players } from './players';",
            '',
            'const Ranked = LinkedRoles.with({});'
        );

        expect(readmeSamples(readme('## Usage', sample)).usage?.code).toBe('const Ranked = LinkedRoles.with({});');
    });

    it("doesn't take a sample from the section after an empty one", () => {
        const usage = ['## Usage', 'Nothing to run.', '## Rules', fence('ts', 'other();')];

        expect(readmeSamples(readme(...INSTALL, ...usage)).usage).toBeUndefined();
    });
});
