import { readFileSync } from 'node:fs';

import { parseSync } from 'vite';

export const PROJECT_MODULE = 'virtual:seedcord-testing/project';

// vite runs a module once for each query
export function loadSource(botFile: string): string {
    return `
let runs = 0;
let current;
const readers = [];
export function readCurrentBot(read) {
    readers.push(read);
    if (current) read(current);
}
export async function load() {
    current = await import(/* @vite-ignore */ ${JSON.stringify(`${botFile}?bot=`)} + runs++);
    for (const read of readers) read(current);
    return current.default;
}`;
}

// what another file gets when it imports the bot file. without this, that import would create a second bot
export function currentBotSource(botFile: string): string {
    const { names, reexported } = valueExports(botFile);
    const variables = names.map((_name, index) => `value${String(index)}`);
    const assignments = names.map((name, index) => `value${String(index)} = bot.${name};`);
    const exports = names.map((name, index) => `value${String(index)} as ${name}`);
    return [
        `import { readCurrentBot } from '${PROJECT_MODULE}';`,
        `let ${variables.join(', ')};`,
        `readCurrentBot((bot) => { ${assignments.join(' ')} });`,
        `export { ${exports.join(', ')} };`,
        ...reexported.map((module) => `export * from ${JSON.stringify(module)};`)
    ].join('\n');
}

interface ValueExports {
    readonly names: readonly string[];
    readonly reexported: readonly string[];
}

function valueExports(file: string): ValueExports {
    const { module } = parseSync(file, readFileSync(file, 'utf8'));
    const exported = module.staticExports.flatMap(({ entries }) => entries).filter(({ isType }) => !isType);
    return {
        names: exported.flatMap(({ exportName: { kind, name } }) => {
            if (kind === 'Default') return ['default'];
            return kind === 'Name' && name !== null ? [name] : [];
        }),
        reexported: exported.flatMap(({ exportName, moduleRequest }) =>
            exportName.kind === 'None' && moduleRequest ? [moduleRequest.value] : []
        )
    };
}
