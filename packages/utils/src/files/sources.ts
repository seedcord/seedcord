import { readFile } from 'node:fs/promises';
import * as path from 'node:path';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { BotLayout } from './BotLayout';
import { decodeFile } from './encodedFile';
import { comparePaths, fileUrl } from './paths';
import { folderEmojisIn } from './readEmojiFolder';
import { botFilesSlot } from './slots';

import type { BotFolder } from './BotLayout';
import type { FolderEmoji } from './readEmojiFolder';
import type { BotFilesSlot, BuiltSlot, ModuleLoader } from './slots';
import type { Buffer } from 'node:buffer';

type BytesLoader = () => Promise<Buffer>;
type Loaders<Loader> = [fullPath: string, load: Loader][];

interface FolderAccess {
    resolve(dir: string): string;
    resolveBundled(dir: string): string;
    resolveListed(dir: string): string;
    layoutAt(folder: string): BotLayout;
    emojiFolder(): string | undefined;
}

class BotFolderAccess implements FolderAccess {
    public constructor(private readonly layout: BotLayout) {}

    public emojiFolder(): string | undefined {
        return this.layout.emojiFolder;
    }

    public resolve(dir: string): string {
        return this.layout.resolve(dir);
    }

    public resolveBundled(dir: string): string {
        const folder = this.resolve(dir);
        this.layout.assertBundled(folder);
        return folder;
    }

    public resolveListed(dir: string): string {
        const folder = this.resolve(dir);
        const problem = this.layout.listedReadProblem(folder);
        if (problem) throw problem;
        return folder;
    }

    public layoutAt(): BotLayout {
        return this.layout;
    }
}

// a plain script or test doesn't have a config
class OpenFolderAccess implements FolderAccess {
    public emojiFolder(): undefined {
        return undefined;
    }

    public resolve(dir: string): string {
        if (!path.isAbsolute(dir)) throw new SeedcordError(SeedcordErrorCode.CoreDirectoryRootUnknown, [dir]);
        return path.resolve(dir);
    }

    public resolveBundled(dir: string): string {
        return this.resolve(dir);
    }

    public resolveListed(dir: string): string {
        return this.resolve(dir);
    }

    public layoutAt(folder: string): BotLayout {
        return BotLayout.openAt(folder);
    }
}

abstract class FileSource {
    public constructor(protected readonly access: FolderAccess) {}

    public abstract emojis(): Promise<FolderEmoji[]>;

    public layoutFor(dir: string): BotLayout {
        return this.access.layoutAt(this.access.resolve(dir));
    }

    public async modules(dir: string): Promise<{ folder: string; files: Loaders<ModuleLoader> }> {
        const folder = this.access.resolveBundled(dir);
        return { folder, files: await this.modulesIn(folder, this.access.layoutAt(folder)) };
    }

    public async files(dir: string): Promise<{ folder: string; files: Loaders<BytesLoader> }> {
        const folder = this.access.resolveListed(dir);
        return { folder, files: await this.filesIn(folder, this.access.layoutAt(folder)) };
    }

    protected abstract modulesIn(folder: string, layout: BotLayout): Promise<Loaders<ModuleLoader>>;
    protected abstract filesIn(folder: string, layout: BotLayout): Promise<Loaders<BytesLoader>>;
}

class DiskFiles extends FileSource {
    public async emojis(): Promise<FolderEmoji[]> {
        const folder = this.access.emojiFolder();
        return folder === undefined ? [] : folderEmojisIn(folder);
    }

    protected async modulesIn(folder: string, layout: BotLayout): Promise<Loaders<ModuleLoader>> {
        const files = await layout.modulesUnder(folder);
        return files.map((file) => [
            file,
            () => import(/* @vite-ignore */ fileUrl(file)) as Promise<Record<string, unknown>>
        ]);
    }

    protected async filesIn(folder: string, layout: BotLayout): Promise<Loaders<BytesLoader>> {
        const all = await DiskFiles.filesUnder(folder, layout);
        const files = all.filter((file) => layout.isListedFile(file));
        return files.map((file) => [file, () => readFile(file)]);
    }

    private static async filesUnder(folder: string, layout: BotLayout): Promise<string[]> {
        const entries = await Array.fromAsync(layout.entriesUnder(folder));
        return entries
            .filter(({ isFolder }) => !isFolder)
            .map(({ path: file }) => file)
            .toSorted(comparePaths);
    }
}

class BuiltFiles extends FileSource {
    private readonly root: string;
    private readonly folders: Set<string>;
    private readonly moduleLoaders: Map<string, ModuleLoader>;
    private readonly fileLoaders: Map<string, BytesLoader>;
    private readonly builtEmojis: readonly FolderEmoji[];

    public constructor(slot: BuiltSlot) {
        const layout = new BotLayout(slot);
        super(new BotFolderAccess(layout));
        const { folders, emojis, modules, listedFiles, sourcePaths = false } = slot;
        this.root = layout.root;
        this.builtEmojis = emojis;
        this.folders = new Set([this.root, ...folders.map((folder) => path.join(this.root, folder))]);
        const pathOf = (key: string): string => (sourcePaths ? key : BotLayout.builtPath(key));
        this.moduleLoaders = new Map(
            Object.entries(modules)
                .filter(([key]) => layout.isModule(path.join(this.root, key)))
                .map(([key, load]) => [path.join(this.root, pathOf(key)), load])
        );
        this.fileLoaders = new Map(
            Object.entries(listedFiles).map(([key, load]) => [
                path.join(this.root, key),
                async () => decodeFile(await load())
            ])
        );
    }

    public emojis(): Promise<FolderEmoji[]> {
        return Promise.resolve([...this.builtEmojis]);
    }

    protected modulesIn(folder: string): Promise<Loaders<ModuleLoader>> {
        return Promise.resolve(this.under(this.moduleLoaders, folder));
    }

    protected filesIn(folder: string): Promise<Loaders<BytesLoader>> {
        return Promise.resolve(this.under(this.fileLoaders, folder));
    }

    private under<Loader>(loaders: Map<string, Loader>, folder: string): Loaders<Loader> {
        if (!this.folders.has(folder)) {
            throw new SeedcordError(SeedcordErrorCode.CoreDirectoryNotBuilt, [folder, this.root]);
        }

        const prefix = path.join(folder, path.sep);
        return loaders
            .entries()
            .filter(([file]) => file.startsWith(prefix))
            .toArray()
            .sort(([a], [b]) => comparePaths(a, b));
    }
}

// every reader of one slot shares its BotLayout
const sources = new WeakMap<BotFilesSlot, FileSource>();

function sourceOf(slot: BotFilesSlot): FileSource {
    const source =
        sources.get(slot) ??
        (slot.kind === 'built' ? new BuiltFiles(slot) : new DiskFiles(new BotFolderAccess(new BotLayout(slot))));
    sources.set(slot, source);
    return source;
}

export function fileSource(): FileSource {
    const slot = botFilesSlot();
    return slot ? sourceOf(slot) : new DiskFiles(new OpenFolderAccess());
}

export function folderEmojis(): Promise<FolderEmoji[]> {
    return fileSource().emojis();
}

export function botFolder(dir: string): BotFolder {
    return fileSource().layoutFor(dir).folderAt(dir);
}

// only an absolute pattern can match when a script runs without a config
export function matchesBotGlobs(file: string, patterns: readonly string[]): boolean {
    return fileSource().layoutFor(file).matchesFiles(file, patterns);
}
