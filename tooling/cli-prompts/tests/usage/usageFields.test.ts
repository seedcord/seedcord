import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { FIRST_PARTY_PLUGINS } from '#src/usage/usageFields';

const PLUGINS = join(import.meta.dirname, '../../../../plugins');
const SCOPE = '@seedcord/plugin-';

function publishedPluginNames(): string[] {
    return readdirSync(PLUGINS, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(join(PLUGINS, entry.name, 'package.json')))
        .map((entry) => {
            const { name } = JSON.parse(readFileSync(join(PLUGINS, entry.name, 'package.json'), 'utf8')) as {
                name: string;
            };
            return name.slice(SCOPE.length);
        })
        .toSorted();
}

describe('FIRST_PARTY_PLUGINS', () => {
    // events never count a plugin that's missing from this list
    it('lists every plugin in the repo', () => {
        expect(Object.keys(FIRST_PARTY_PLUGINS).toSorted()).toEqual(publishedPluginNames());
    });
});
