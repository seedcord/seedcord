import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import { undeclaredImportsIn, unpassedPeers } from '#src/lib/published-deps';

const core = {
    name: '@seedcord/core',
    peerDependencies: { '@discordjs/builders': '^1.14.1', envapt: '^9.2.0', react: '^19.0.0' },
    peerDependenciesMeta: { react: { optional: true } }
};

describe('unpassedPeers', () => {
    it("reports each required peer of a dependency that the dependent doesn't list", () => {
        const cli = {
            name: 'seedcord',
            dependencies: { '@seedcord/core': '^0.15.0' },
            peerDependencies: { envapt: '^9.2.0' }
        };
        const transport = {
            name: '@seedcord/http',
            dependencies: { '@seedcord/core': '^0.15.0', '@discordjs/builders': '^1.14.1' },
            peerDependencies: { envapt: '^9.2.0' }
        };
        const thirdParty = { name: 'plugin', dependencies: { ink: '^8.0.0' } };

        expect(unpassedPeers([core, cli, transport, thirdParty])).toEqual([
            { dependent: 'seedcord', dependency: '@seedcord/core', peer: '@discordjs/builders' }
        ]);
    });
});

async function distWith(files: Record<string, string>): Promise<AsyncDisposable & { path: string }> {
    const dist = await mkdtempDisposable(join(tmpdir(), 'published-deps-'));
    for (const [file, contents] of Object.entries(files)) {
        await mkdir(join(dist.path, file, '..'), { recursive: true });
        await writeFile(join(dist.path, file), contents);
    }
    return dist;
}

describe('undeclaredImportsIn', () => {
    const manifest = {
        name: 'seedcord',
        dependencies: { '@seedcord/core': '^0.15.0' },
        peerDependencies: { vite: '^8.4.0' }
    };

    it('reports a package that the types import without declaring it', async () => {
        const declarations = [
            'import { Except } from "type-fest";',
            'import { PluginOption } from "vite";',
            'import { CommandMetadataKey } from "@seedcord/core/internal";',
            'import { readFile } from "node:fs/promises";',
            'import { EventEmitter } from "events";',
            'import { env } from "cloudflare:workers";',
            'import type { Config } from "seedcord";',
            'import { t as schema } from "./schema-Ch0t5wgp.mjs";',
            'export * from "croner";',
            'type Lazy = typeof import("ink");'
        ].join('\n');

        await using dist = await distWith({ 'index.d.mts': declarations });

        expect(undeclaredImportsIn(manifest, dist.path)).toEqual(['type-fest', 'croner', 'ink']);
    });

    it('skips the code samples inside doc comments', async () => {
        const declarations = [
            '/**',
            ' * @example',
            " * import { PermissionFlagsBits } from 'discord.js';",
            ' */',
            '// import x from "y";'
        ].join('\n');
        await using dist = await distWith({ 'index.d.mts': declarations });

        expect(undeclaredImportsIn(manifest, dist.path)).toEqual([]);
    });

    it('reads the built code as well as the built types', async () => {
        await using dist = await distWith({
            'index.d.mts': 'import { Except } from "type-fest";\n',
            'chunks/rest.mjs': 'import { REST } from "@discordjs/rest";\n',
            'index.mjs.map': '{"sources":["import x from \\"ink\\""]}\n'
        });

        expect(undeclaredImportsIn(manifest, dist.path).toSorted()).toEqual(['@discordjs/rest', 'type-fest']);
    });
});
