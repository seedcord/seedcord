import { readdir } from 'node:fs/promises';
import * as path from 'node:path';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { partition } from 'es-toolkit/array/partition';
// node's esm loader needs the .js because picomatch doesn't have an exports map
import picomatch from 'picomatch/posix.js';

import { asError } from '#src/misc/asError';

import { comparePaths, isInside, posixRelative, toPosixPath } from './paths';

// every path here is root-relative with a leading slash, like '/locales'. one beside a ./src root reads '/../logs'
export interface BotLayoutData {
    readonly root: string;
    // the folders from files in seedcord.config.ts
    readonly listed: readonly string[];
    // outDir and the logs folder
    readonly skippedFolders: readonly string[];
    // where seedcord.config.ts is. undefined when a script runs without a config
    readonly configFile?: string | undefined;
    // emojis.dir from that config, undefined in the same case
    readonly emojiFolder?: string | undefined;
}

export interface BotEntry {
    path: string;
    isFolder: boolean;
}

const MODULE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs'];
const DECLARATION_EXTENSIONS = ['.d.ts', '.d.mts'];
const CODE_AND_MAP_EXTENSIONS = [...MODULE_EXTENSIONS, '.map'];
const PROJECT_FILE_GLOBS = [
    'seedcord.config.*',
    'tsconfig*.json',
    'package.json',
    'pnpm-lock.yaml',
    'package-lock.json',
    'yarn.lock',
    'bun.lock',
    'bun.lockb'
];
const isProjectFileName = picomatch(PROJECT_FILE_GLOBS);

// the symbols tinyglobby's escapePath escapes in a posix path.
// i would use the dependency directly, but the edge bundle can't resolve tinyglobby's fs import
const GLOB_SYMBOLS = /[()[\]{}*?|]|[!+@](?=\()/g;

// vite's import.meta.glob and picomatch both read a backslash as an escape
function escapeGlob(text: string): string {
    return text.replaceAll(GLOB_SYMBOLS, String.raw`\$&`);
}

// a key of '/' is base itself
function globFolder(base: string, key: string): string {
    return escapeGlob(key === '/' ? base : `${base}${key}`);
}

function moduleGlobsIn(folder: string): string[] {
    return [
        ...MODULE_EXTENSIONS.map((extension) => `${folder}/*${extension}`),
        ...DECLARATION_EXTENSIONS.map((extension) => `!${folder}/*${extension}`)
    ];
}

function endsWithAny(file: string, extensions: string[]): boolean {
    const name = path.basename(file);
    return extensions.some((extension) => name.endsWith(extension));
}

function isModulePath(file: string): boolean {
    return endsWithAny(file, MODULE_EXTENSIONS) && !endsWithAny(file, DECLARATION_EXTENSIONS);
}

function isSkippedName(name: string): boolean {
    return name.startsWith('.') || name === 'node_modules';
}

// the CLI writes this layout's data into the slot for seedcord dev and the built bot
export class BotLayout {
    public readonly root: string;
    public readonly configFile: string | undefined;
    public readonly emojiFolder: string | undefined;
    private readonly data: Readonly<BotLayoutData>;
    private readonly listedPaths: readonly string[];
    private readonly skippedPaths: readonly string[];

    public constructor({ root, listed, skippedFolders, configFile, emojiFolder }: BotLayoutData) {
        this.root = path.resolve(root);
        this.data = Object.freeze({
            root: this.root,
            listed: [...listed],
            skippedFolders: [...skippedFolders],
            configFile,
            emojiFolder
        });
        this.listedPaths = this.data.listed.map((key) => this.pathOf(key));
        this.skippedPaths = this.data.skippedFolders.map((key) => this.pathOf(key));
        this.configFile = configFile === undefined ? undefined : this.pathOf(configFile);
        this.emojiFolder = emojiFolder === undefined ? undefined : this.pathOf(emojiFolder);
    }

    // a script that reads an absolute folder without a config gets every file in it
    public static openAt(folder: string): BotLayout {
        return new BotLayout({ root: folder, listed: ['/'], skippedFolders: [] });
    }

    // the extension vite gives a file once it builds it
    public static builtExtension(file: string): string {
        return isModulePath(file) ? '.js' : `${path.extname(file)}.js`;
    }

    // a built bot reports each module by the path of the file it became
    public static builtPath(key: string): string {
        return key.slice(0, key.length - path.extname(key).length) + BotLayout.builtExtension(key);
    }

    // the shape vite gives import.meta.glob keys and root imports, relative to base with a leading slash
    public static keyUnder(base: string, file: string): string {
        return `/${posixRelative(base, file)}`;
    }

    public resolve(dir: string): string {
        return path.resolve(this.root, dir);
    }

    public keyOf(file: string): string {
        return BotLayout.keyUnder(this.root, file);
    }

    // vite also passes virtual ids like \0seedcord:entry here
    public holds(file: string): boolean {
        return path.isAbsolute(file) && isInside(this.root, file);
    }

    public isSkipped(file: string): boolean {
        if (this.skippedPaths.some((folder) => isInside(folder, file))) return true;
        if (this.isProjectFile(file)) return true;
        const base = this.holds(file) ? this.root : this.projectDir();
        return isInside(base, file) && path.relative(base, file).split(path.sep).some(isSkippedName);
    }

    // also true for one written after the layout was built
    public isProjectFile(file: string): boolean {
        const configDir = this.configDir();
        if (configDir === undefined) return false;
        // on windows, path.relative treats c:/proj and C:\proj as one folder
        return path.relative(configDir, path.dirname(file)) === '' && isProjectFileName(path.basename(file));
    }

    public bundleProblem(folder: string): SeedcordError | undefined {
        if (!this.holds(folder)) return new SeedcordError(SeedcordErrorCode.CorePathOutsideRoot, [folder, this.root]);
        if (this.isSkipped(folder)) return new SeedcordError(SeedcordErrorCode.CoreDirectorySkipped, [folder]);
        return undefined;
    }

    // only the CLI checks inProject. a built bot's root is outDir or /bot
    public listedReadProblem(folder: string): SeedcordError | undefined {
        if (!this.isListed(folder)) return new SeedcordError(SeedcordErrorCode.CoreDirectoryNotListed, [folder]);
        if (this.isSkipped(folder)) return new SeedcordError(SeedcordErrorCode.CoreDirectorySkipped, [folder]);
        return undefined;
    }

    // a folder in files can sit anywhere in here
    public inProject(folder: string): boolean {
        return isInside(this.projectDir(), folder);
    }

    public listedBesideRoot(): string[] {
        return this.listedPaths.filter((folder) => !this.holds(folder));
    }

    // the build writes each listed file to _virtual/files plus this key.
    // it starts at the project folder because a locales folder
    // beside a ./src root would key as /../locales/en.json from root,
    // and the build would write it outside _virtual/files
    public listedKeyOf(file: string): string {
        return BotLayout.keyUnder(this.projectDir(), file);
    }

    public assertBundled(folder: string): void {
        const problem = this.bundleProblem(folder);
        if (problem) throw problem;
    }

    public isListed(folder: string): boolean {
        return this.listedPaths.some((listed) => isInside(listed, folder));
    }

    public isModule(file: string): boolean {
        return this.holds(file) && isModulePath(file) && !this.isSkipped(file);
    }

    public isListedFile(file: string): boolean {
        return this.isListed(file) && !endsWithAny(file, CODE_AND_MAP_EXTENSIONS) && !this.isSkipped(file);
    }

    public folderAt(dir: string): BotFolder {
        return new BotFolder(this.resolve(dir), this);
    }

    public async modulesUnder(folder: string): Promise<string[]> {
        const entries = await Array.fromAsync(this.entriesUnder(folder));
        return entries
            .filter(({ path: file, isFolder }) => !isFolder && this.isModule(file))
            .map(({ path: file }) => file)
            .toSorted(comparePaths);
    }

    // never reads inside a skipped folder
    public async *entriesUnder(folder: string): AsyncGenerator<BotEntry> {
        const entries = await readdir(folder, { withFileTypes: true }).catch((error: unknown) => {
            throw new SeedcordError(SeedcordErrorCode.CorePathUnreadable, [folder, asError(error).message], {
                cause: error
            });
        });
        for (const entry of entries) {
            const entryPath = path.join(folder, entry.name);
            if (this.isSkipped(entryPath)) continue;
            if (entry.isDirectory()) {
                yield { path: entryPath, isFolder: true };
                yield* this.entriesUnder(entryPath);
            } else if (entry.isFile()) {
                yield { path: entryPath, isFolder: false };
            }
        }
    }

    // base is the folder import.meta.glob resolves the patterns against, relative to root
    public moduleGlobs(base = '.'): string[] {
        return [...moduleGlobsIn(`${globFolder(base, '/')}/**`), ...this.globExcludes(base)];
    }

    public moduleGlobsDirectlyIn(folder: string): string[] {
        return [...moduleGlobsIn(globFolder('.', this.keyOf(folder))), ...this.globExcludes('.')];
    }

    // picomatch/posix runs on workerd, which throws on node's path.matchesGlob
    public matchesFiles(file: string, patterns: readonly string[]): boolean {
        const [excludes, includes] = partition(patterns, (pattern) => pattern.startsWith('!'));
        const posixFile = toPosixPath(file);
        const matches = (pattern: string): boolean => picomatch.isMatch(posixFile, this.rootedGlob(pattern));
        return includes.some(matches) && !excludes.some((pattern) => matches(pattern.slice(1)));
    }

    public listedFileGlobs(base = '.'): string[] {
        const folders = this.data.listed.map((key) => globFolder(base, key));
        return [
            ...folders.flatMap((folder) => [
                `${folder}/**/*`,
                ...CODE_AND_MAP_EXTENSIONS.map((extension) => `!${folder}/**/*${extension}`)
            ]),
            ...this.globExcludes(base)
        ];
    }

    public toJSON(): Readonly<BotLayoutData> {
        return this.data;
    }

    // a built bot resolves these against its own root, where a skipped key like '/../dist' is the bot itself.
    // the built entry writes its own configFile, relative to outDir
    public bundledData(): Pick<BotLayoutData, 'listed' | 'skippedFolders'> {
        return {
            listed: [...this.data.listed],
            skippedFolders: this.data.skippedFolders.filter((key) => this.holds(this.pathOf(key)))
        };
    }

    private configDir(): string | undefined {
        return this.configFile === undefined ? undefined : path.dirname(this.configFile);
    }

    private projectDir(): string {
        return this.configDir() ?? this.root;
    }

    // import.meta.glob already skips dotfiles, dot-folders and node_modules
    private globExcludes(base: string): string[] {
        const folders = this.data.skippedFolders.map((key) => `!${globFolder(base, key)}/**`);
        const configDir = this.configDir();
        const projectFiles =
            configDir === undefined
                ? []
                : PROJECT_FILE_GLOBS.map((name) => `!${globFolder(base, this.keyOf(configDir))}/${name}`);
        return [...folders, ...projectFiles];
    }

    // the root's own [ or ( matches as plain text
    private rootedGlob(pattern: string): string {
        const root = escapeGlob(toPosixPath(this.root));
        if (!path.isAbsolute(pattern)) return path.posix.join(root, toPosixPath(pattern));
        if (!isInside(this.root, pattern)) return toPosixPath(pattern);
        return path.posix.join(root, posixRelative(this.root, pattern));
    }

    private pathOf(key: string): string {
        return path.resolve(this.root, `.${key}`);
    }
}

// one folder of the bot, like the handlers folder
export class BotFolder {
    public constructor(
        public readonly path: string,
        private readonly layout: BotLayout
    ) {}

    // whether importFiles on this folder imports the file
    public holdsModule(file: string): boolean {
        return isInside(this.path, file) && this.layout.isModule(file);
    }

    // a skipped file counts as outside the folder
    public holds(file: string): boolean {
        return isInside(this.path, file) && !this.layout.isSkipped(file);
    }

    public moduleGlobsDirectlyIn(): string[] {
        return this.layout.moduleGlobsDirectlyIn(this.path);
    }

    // a relative glob resolves against the bot's root, which is this folder when a script runs without a config
    public matchesFiles(file: string, patterns: readonly string[]): boolean {
        return this.layout.matchesFiles(file, patterns);
    }

    public assertBundled(): void {
        this.layout.assertBundled(this.path);
    }
}
