import { describe, expect, it } from 'vite-plus/test';

import { undeclaredImports, unpassedPeers } from '#src/lib/published-deps';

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

describe('undeclaredImports', () => {
    const manifest = {
        name: 'seedcord',
        dependencies: { '@seedcord/core': '^0.15.0' },
        peerDependencies: { vite: '^8.4.0' }
    };

    it('reports a package that the types import without declaring it', () => {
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

        expect(undeclaredImports(manifest, declarations)).toEqual(['type-fest', 'croner', 'ink']);
    });

    it('skips the code samples inside doc comments', () => {
        const declarations = [
            '/**',
            ' * @example',
            " * import { PermissionFlagsBits } from 'discord.js';",
            ' */',
            '// import x from "y";'
        ].join('\n');

        expect(undeclaredImports(manifest, declarations)).toEqual([]);
    });
});
