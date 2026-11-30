import { captureLogs } from '@seedcord/logger/internal';
import { describe, expect, it } from 'vite-plus/test';

import { warnOnCoreCopies } from '#core/project/warnOnCoreCopies';
import { tempProject } from '#tests/tempProject';

const manifest = (name: string, fields: Record<string, Record<string, string>> = {}): string =>
    JSON.stringify({ name, ...fields });

const ONE_COPY = {
    'package.json': manifest('bot', { dependencies: { '@seedcord/gateway': '*', '@seedcord/plugin-tags': '*' } }),
    'node_modules/@seedcord/core/package.json': manifest('@seedcord/core'),
    'node_modules/@seedcord/gateway/package.json': manifest('@seedcord/gateway', {
        dependencies: { '@seedcord/core': '*' }
    }),
    'node_modules/@seedcord/plugin-tags/package.json': manifest('@seedcord/plugin-tags', {
        peerDependencies: { '@seedcord/core': '*' }
    })
};

describe('warnOnCoreCopies', () => {
    it('warns with each copy of @seedcord/core and the packages that need it', async () => {
        using logs = captureLogs();
        await using project = await tempProject({
            ...ONE_COPY,
            'node_modules/@seedcord/plugin-tags/node_modules/@seedcord/core/package.json': manifest('@seedcord/core')
        });

        warnOnCoreCopies(project.root);

        const [warning, ...more] = logs.at('warn');
        expect(more).toHaveLength(0);
        expect(warning).toContain('@seedcord/gateway');
        expect(warning).toContain('@seedcord/plugin-tags');
        expect(warning).toContain('plugin-tags/node_modules/@seedcord/core');
    });

    it("doesn't warn when every package needs the same copy", async () => {
        using logs = captureLogs();
        await using project = await tempProject(ONE_COPY);

        warnOnCoreCopies(project.root);

        expect(logs.at('warn')).toHaveLength(0);
    });
});
