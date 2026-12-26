import { dirname, resolve } from 'node:path';

import { defaultHoverInfoProcessor, rendererRich, transformerTwoslash } from '@shikijs/twoslash';
import { SymbolRef } from '@seedcord/docs-engine/client';
import { highlightToHtml } from '@seedcord/ui/code/shiki';
import ts from 'typescript';
import { createTwoslasher } from 'twoslash';
import { removeCodeRanges, resolveNodePositions, splitLines } from 'twoslash-protocol';

import { commonIndent } from '#lib/dedent';
import { DocsLinks } from '#lib/DocsLinks';
import { cleanFence } from '#lib/fence';
import { formatHoverType } from '#lib/formatHoverType';
import { SAMPLE_AUGMENTATION } from '#lib/sampleTypes';

import type {
    TwoslashRenderer,
    TwoslashShikiFunction,
    TwoslashShikiReturn,
    TwoslashTypesCache
} from '@shikijs/twoslash';
import type { CodeRepresentation } from '@seedcord/ui';
import type { HighlightLanguage } from '@seedcord/ui/code/shiki';
import type { NodeHover, Range } from 'twoslash-protocol';

type HoverWithRef = NodeHover & { ref?: SymbolRef };

// twoslashBlock compiles a fence itself to reach prettier, then hands the result to the transformer through here
function oneEntryCache(): TwoslashTypesCache {
    let previous: { key: string; data: TwoslashShikiReturn } | null = null;
    // twoslash reports different errors for one sample under tsx
    const keyFor = (code: string, lang: string | undefined): string => `${lang ?? ''} ${code}`;

    return {
        read: (code, lang) => (previous?.key === keyFor(code, lang) ? previous.data : null),
        write: (code, data, lang) => {
            previous = { key: keyFor(code, lang), data };
        }
    };
}

// one cache each because a check compile reused for a hovers fence would render it bare
const CACHE = { check: oneEntryCache(), hovers: oneEntryCache() };

// the twoslasher and every renderer hook run sync. prettier only formats async
const formatted = new Map<string, string>();

const LEADING_MODIFIER = /^\(([\w-]+)\)\s+/gm;
const IMPORT_STATEMENT = /\nimport .*$/;

// twoslash erases a hover that prints as a bare `interface Name`
function hoverInfo(text: string): string {
    const processed = defaultHoverInfoProcessor(text);
    if (processed) return processed;

    return text.replaceAll(LEADING_MODIFIER, '').replace(IMPORT_STATEMENT, '').trim();
}

const rich = rendererRich({
    // an absolutely positioned popup gets clipped by the code block's scroll area
    queryRendering: 'line',
    completionIcons: false,
    jsdoc: false,
    processHoverInfo: (text) => formatted.get(text) ?? hoverInfo(text)
});

const renderer: TwoslashRenderer = {
    ...rich,
    lineError(error) {
        const nodes = rich.lineError?.call(this, error) ?? [];
        const [first] = nodes;
        // without this cap, an error that spans several lines puts the middle hundreds of columns out, and
        // the css makes its box that wide
        const firstLine = this.meta.twoslash?.code.split('\n')[error.line];
        const end = Math.min(error.character + error.length, firstLine?.length ?? Infinity);
        // css reads this to put the caret under the middle of the squiggle
        const middle = (error.character + end) / 2;
        if (first?.type === 'element') {
            first.properties = { ...first.properties, style: `--ts-col:${String(middle)}` };
        }

        return nodes;
    },
    nodeStaticInfo(info, node) {
        const element = rich.nodeStaticInfo.call(this, info, node);
        const { ref } = info as HoverWithRef;
        const href = ref ? DocsLinks.current().href(ref) : null;
        if (!ref || !href || element.type !== 'element') return element;

        element.properties = { ...element.properties, 'data-ref-href': href, 'data-ref-symbol': ref.symbol };

        return element;
    },
    nodeCompletion(completion, node) {
        const partial = rich.nodeCompletion?.call(this, completion, node) ?? {};
        if (partial.type !== 'element') return partial;

        // the list moves to the line's left edge once it becomes a block
        const style = `--ts-col:${String(completion.character)}`;

        return { ...partial, properties: { ...partial.properties, style } };
    }
};

function indentRanges(code: string, width: number): [number, number][] {
    return splitLines(code).reduce<[number, number][]>((ranges, [line, start]) => {
        if (line.trim()) ranges.push([start, start + width]);
        return ranges;
    }, []);
}

const compile = createTwoslasher();

const virtualFile = (extension: string): string => `index.${extension}`;

function leafAt(node: ts.Node, source: ts.SourceFile, offset: number): ts.Node {
    for (const child of node.getChildren(source)) {
        if (child.getStart(source) <= offset && offset < child.getEnd()) return leafAt(child, source, offset);
    }

    return node;
}

// a cut removes the imports that resolve these symbols
function beforeCuts(offset: number, removals: readonly Range[]): number {
    return removals
        .toSorted((a, b) => a[0] - b[0])
        .reduce((moved, [start, end]) => (start <= moved ? moved + (end - start) : moved), offset);
}

function refOf(checker: ts.TypeChecker, symbol: ts.Symbol, member?: string): SymbolRef | null {
    const declared = symbol.declarations?.[0]?.getSourceFile().fileName;
    if (!declared) return null;

    const name = checker.getFullyQualifiedName(symbol);
    return SymbolRef.fromDeclaration(declared, member ? `${name}.${member}` : name);
}

// a member links to the nearest documented class above the receiver, whichever package declares it.
// the reference site lists inherited members on every class page.
function memberRef(checker: ts.TypeChecker, access: ts.PropertyAccessExpression): SymbolRef | null {
    let owner = checker.getApparentType(checker.getTypeAtLocation(access.expression)).getSymbol();
    for (; owner; owner = checker.getDeclaredTypeOfSymbol(owner).getBaseTypes()?.[0]?.getSymbol()) {
        const ref = refOf(checker, owner, access.name.text);
        if (ref) return ref;
    }

    return null;
}

function refAt(checker: ts.TypeChecker, source: ts.SourceFile, offset: number): SymbolRef | null {
    const leaf = leafAt(source, source, offset);
    if (ts.isPropertyAccessExpression(leaf.parent) && leaf.parent.name === leaf) {
        const ref = memberRef(checker, leaf.parent);
        if (ref) return ref;
    }

    const symbol = checker.getSymbolAtLocation(leaf);
    const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    return target ? refOf(checker, target) : null;
}

function attachRefs(input: string, extension: string, result: ReturnType<typeof compile>): void {
    const hovers = result.nodes.filter((node): node is NodeHover => node.type === 'hover');
    const env = [...(compile.getCacheMap()?.values() ?? [])][0];
    if (hovers.length === 0 || !env) return;

    const virtual = virtualFile(extension);
    // twoslash deletes the virtual file when the run ends
    env.createFile(virtual, input);
    try {
        const program = env.languageService.getProgram();
        const source = program?.getSourceFiles().find((file) => file.fileName === virtual);
        if (!program || !source) return;

        const checker = program.getTypeChecker();
        for (const hover of hovers) {
            const ref = refAt(checker, source, beforeCuts(hover.start, result.meta.removals));
            if (ref) (hover as HoverWithRef).ref = ref;
        }
    } finally {
        env.deleteFile(virtual);
    }
}

// a cut inside a class body leaves every visible line indented under a method that no longer renders
const dedenting: TwoslashShikiFunction = (input, extension, options) => {
    const result = compile(input, extension, options);
    attachRefs(input, extension ?? 'ts', result);
    const width = commonIndent(result.code);
    if (!Number.isFinite(width) || width === 0) return result;

    const { code, nodes } = removeCodeRanges(result.code, indentRanges(result.code, width), result.nodes);

    return { ...result, code, nodes: resolveNodePositions(nodes, code) };
};

async function learnFormatting(nodes: TwoslashShikiReturn['nodes']): Promise<void> {
    const pending = new Map<string, Promise<string>>();
    for (const node of nodes) {
        // the renderer runs a query popup through processHoverInfo too
        const formattable = node.type === 'hover' || node.type === 'query';
        if (!formattable || formatted.has(node.text) || pending.has(node.text)) continue;
        pending.set(node.text, formatHoverType(hoverInfo(node.text)));
    }

    await Promise.all(
        pending.entries().map(([text, printed]) => printed.then((value) => void formatted.set(text, value)))
    );
}

// typescript resolves the extends chain itself. the bundler rewrites a require.resolve of a json file
function sampleCompilerOptions(): ts.CompilerOptions {
    const configPath = resolve(process.cwd(), 'tsconfig.samples.json');
    const { config, error } = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
    if (error) throw new Error(`${configPath}: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`);

    const parsed = ts.parseJsonConfigFileContent(config, ts.sys, dirname(configPath));
    if (parsed.errors.length > 0) {
        throw new Error(parsed.errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, '\n')).join('\n'));
    }

    return parsed.options;
}

const BASE_OPTIONS = {
    compilerOptions: sampleCompilerOptions(),
    extraFiles: { 'seedcord-gen.ts': SAMPLE_AUGMENTATION }
};

// hovers make twoslash query typescript on every identifier. that triples what a fence costs to compile
const TWOSLASH_OPTIONS = {
    check: { ...BASE_OPTIONS, handbookOptions: { noStaticSemanticInfo: true } },
    hovers: { ...BASE_OPTIONS, handbookOptions: { noStaticSemanticInfo: false } }
};

// the transformer aliases the fence lang before it reads the cache. the pre-warm below writes it
const LANG_ALIAS: Record<string, string> = { typescript: 'ts' };

const SHARED = {
    langs: ['ts', 'tsx'],
    langAlias: LANG_ALIAS,
    twoslasher: dedenting
};

// a hovered token puts its whole printed type into the markup
const withoutHovers: TwoslashRenderer = { ...renderer, nodeStaticInfo: (_info, node) => node };

const TRANSFORMER = {
    check: transformerTwoslash({
        ...SHARED,
        renderer: withoutHovers,
        typesCache: CACHE.check,
        twoslashOptions: TWOSLASH_OPTIONS.check
    }),
    hovers: transformerTwoslash({
        ...SHARED,
        renderer,
        typesCache: CACHE.hovers,
        twoslashOptions: TWOSLASH_OPTIONS.hovers
    })
};

export type FenceMode = 'off' | keyof typeof TRANSFORMER;

export async function twoslashBlock(
    code: string,
    lang: HighlightLanguage,
    mode: FenceMode
): Promise<CodeRepresentation> {
    if (mode === 'off') return { text: code, html: await highlightToHtml(code, lang) };

    const text = cleanFence(code);
    // type-checking every block stalls next dev past a handful on one page
    if (process.env.TWOSLASH === '0') return { text, html: await highlightToHtml(text, lang) };

    const extension = LANG_ALIAS[lang] ?? lang;
    await DocsLinks.load();
    try {
        // prettier has to finish before the sync renderer reads a hover
        const compiled = dedenting(code, extension, TWOSLASH_OPTIONS[mode]);
        await learnFormatting(compiled.nodes);
        CACHE[mode].write(code, compiled, extension);

        // a sample that stopped compiling would otherwise render as plain text and pass the build
        const options = { transformers: [TRANSFORMER[mode]], throwOnFailure: true };

        return { text, html: await highlightToHtml(code, lang, options) };
    } catch (error) {
        // a bad marker reaches typescript as a bare "Debug Failure" without a file or line
        throw new Error(`twoslash failed on this sample:\n\n${code}\n\n${String(error)}`, { cause: error });
    }
}
