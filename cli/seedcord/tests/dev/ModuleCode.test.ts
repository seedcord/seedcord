import { describe, expect, it } from 'vite-plus/test';

import { ModuleCode } from '#commands/dev/runtime/ModuleCode';

import type { DevEnvironment, EnvironmentModuleNode, Rollup } from 'vite';

const PLUGIN = '/src/plugin.ts';
const PAGE_CSS = '/src/page.css';
const PAGE_TS = '/src/page.ts';

// a node needs only the fields that changed() reads
function node(id: string, file: string, importers: EnvironmentModuleNode[] = []): EnvironmentModuleNode {
    return { id, url: id, file, importers: new Set(importers) } as unknown as EnvironmentModuleNode;
}

function built(code: ModuleCode, id: string, source: string): void {
    const { handler } = code.transform as { handler: (this: unknown, source: string, id: string) => void };
    // justified: the handler reads only getCombinedSourcemap from its plugin context
    const context = { getCombinedSourcemap: () => ({ mappings: 'AAAA' }) as Rollup.SourceMap };
    handler.call(context, source, id);
}

// justified: changed() calls only transformRequest, and a rebuild here gives the same code
function rebuildingTo(code: ModuleCode, sources: Record<string, string>): DevEnvironment {
    return {
        transformRequest: (url: string) => {
            built(code, url, sources[url] ?? '');
            return Promise.resolve(null);
        }
    } as unknown as DevEnvironment;
}

describe('ModuleCode.changed', () => {
    it('skips the plain node that stock vite adds for the file behind an unchanged ?url import', async () => {
        const code = new ModuleCode();
        const sources = { [`${PAGE_CSS}?url`]: 'export default "/src/page.css"' };
        built(code, `${PAGE_CSS}?url`, sources[`${PAGE_CSS}?url`]);
        const urlImport = node(`${PAGE_CSS}?url`, PAGE_CSS, [node(PLUGIN, PLUGIN)]);
        const plain = node(PAGE_CSS, PAGE_CSS, [urlImport]);

        await expect(code.changed(rebuildingTo(code, sources), [plain, urlImport])).resolves.toEqual([]);
    });

    it('keeps a file that another file loads with import() before the bot ran that import', async () => {
        const code = new ModuleCode();
        const page = node(PAGE_TS, PAGE_TS, [node(PLUGIN, PLUGIN)]);

        await expect(code.changed(rebuildingTo(code, {}), [page])).resolves.toEqual([page]);
    });
});
