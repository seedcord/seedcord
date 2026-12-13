import { paint } from '@seedcord/errors';
import { displayPath } from '@seedcord/errors/internal';
import { HostPlugins } from '@seedcord/types/internal';
import { formatFilePath, importFiles } from '@seedcord/utils';
import { botFolder, vitePluginThrew } from '@seedcord/utils/internal';

import { contributionOf } from '#src/plugin/PluginRegistry';

import { importSaved } from './importFile';

import type { CoreBase } from '#interfaces/CoreBase';
import type { PluginLike } from '#src/plugin/Plugin';
import type { Attachment, Contribution, PluginRegistry } from '#src/plugin/PluginRegistry';
import type { Logger } from '@seedcord/logger';
import type { HmrUpdateEvent } from '@seedcord/types';

// FolderExports reads each attached plugin's contributes through it
export type ContributionHost = Pick<CoreBase, typeof HostPlugins>;

interface FolderExportsOptions<TUnit> {
    /** The folder to load. If you don't pass one, `load()` registers only what attached plugins contribute. */
    dir?: string | undefined;
    /** Folders inside `dir` to skip, like a middlewares folder that a second `FolderExports` loads. */
    exclude?: readonly string[];
    /**
     * Receives every value that a file exports. It also receives every class in each attached plugin's
     * `contributes`. The ones that it accepts are the folder's "units".
     */
    is: (value: unknown) => value is TUnit;
    /** `from` is the unit's file, or the plugin that contributes it, like `polls plugin`. */
    register: (unit: TUnit, from: string) => void;
    unregister: (unit: TUnit) => void;
    logger: Logger;
    /** The bot. Plugins should pass `this.core`. */
    host: ContributionHost;
}

// the CLI's command scan calls this too
export function contributedUnits<TUnit>(
    { key, classes }: Contribution,
    is: (value: unknown) => value is TUnit
): { source: string; units: TUnit[] } {
    // #fileToUnits keeps this label next to real file paths. it can't clash with one because file paths are absolute
    return { source: `${key} plugin`, units: classes.flatMap((Class) => (is(Class) ? [Class] : [])) };
}

// CommandScanner calls this too because the CLI has to deploy for a bot exactly when the bot would
export function folderInUse(folder: string | undefined, unitCount: number): boolean {
    return folder !== undefined || unitCount > 0;
}

const displayName = (unit: unknown): string => (typeof unit === 'function' ? unit.name : 'export');

/**
 * Registers the values that the files in one folder export, and keeps them registered while you
 * edit those files under `seedcord dev`. `is` picks which exports count.
 *
 * A value that two files export, like a class and the barrel that re-exports it, registers once and
 * unregisters once neither file exports it.
 *
 * Call `load()` from your plugin's `init()` and `handle()` from its `onHmr()`.
 *
 * @example
 * ```ts
 * this.jobs = new FolderExports({
 *     dir,
 *     is: isJob,
 *     register: (job) => this.registry.set(job.name, job),
 *     unregister: (job) => this.registry.delete(job.name),
 *     logger: this.logger,
 *     host: this.core
 * });
 * ```
 */
export class FolderExports<TUnit> {
    readonly #options: FolderExportsOptions<TUnit>;
    readonly #dir: string | undefined;
    readonly #hmrLogger: Logger;
    // no import.meta.hot.data stash needed because a leaf reload never reconstructs the singleton holding these
    readonly #fileToUnits = new Map<string, Set<TUnit>>();
    // a moved unit's new file can load before its old file unloads
    readonly #blockedFiles = new Set<string>();
    // the plugin instance each attach key had at the last load. a different one means seedcord dev replaced it
    readonly #loadedPlugins = new Map<string, PluginLike>();

    constructor(options: FolderExportsOptions<TUnit>) {
        this.#options = options;
        this.#dir = options.dir;
        this.#hmrLogger = options.logger.withChannel('hmr');
    }

    /**
     * Imports every file in the folder and registers each unit once, then registers what each attached
     * plugin contributes.
     *
     * @throws A **SeedcordError** when a file throws while it imports.
     * @throws Whatever `register` throws.
     */
    public async load(): Promise<void> {
        // a plugin that disconnects and inits again registers the whole folder again
        this.#fileToUnits.clear();
        this.#blockedFiles.clear();
        this.#loadedPlugins.clear();
        for await (const { fullPath, imported } of this.#folderFiles()) {
            if (this.#holds(fullPath)) this.#register(fullPath, this.#unitsIn(imported));
        }
        for (const attachment of this.#attachments) this.#registerContributed(attachment);
    }

    /**
     * Imports every file in the folder and returns what `is` accepts, without registering any of it.
     * Call it from your plugin's `codegen()`, which runs without `init()`.
     *
     * @throws A **SeedcordError** when a file throws while it imports.
     * @example
     * ```ts
     * public override async codegen() {
     *     const jobs = await this.jobFiles.scan();
     *     return { jobs: Object.fromEntries(jobs.map((job) => [job.name, job])) };
     * }
     * ```
     */
    public async scan(): Promise<TUnit[]> {
        const units = new Set<TUnit>();
        for await (const { fullPath, imported } of this.#folderFiles()) {
            if (!this.#holds(fullPath)) continue;
            for (const unit of this.#unitsIn(imported)) units.add(unit);
        }

        for (const attachment of this.#attachments) {
            for (const unit of this.#contributedBy(attachment).units) units.add(unit);
        }

        return [...units];
    }

    // labels like `polls plugin` for each plugin that seedcord dev reloaded with different classes.
    // CommandRegistry reads them before handle() swaps the classes in because dev asks before it deploys
    /** @internal */
    public changedContributions(): string[] {
        return this.#replaced.flatMap((attachment) => {
            const { source, units } = this.#contributedBy(attachment);
            const held = this.#fileToUnits.get(source) ?? new Set<TUnit>();
            return new Set(units).symmetricDifference(held).size > 0 ? [source] : [];
        });
    }

    // false means the registry skips listening and deploying because the bot may do that job itself
    /** @internal */
    public get inUse(): boolean {
        return folderInUse(this.#dir, this.#fileToUnits.size);
    }

    /**
     * Unloads or reloads the files in this folder that an {@link HmrUpdateEvent} affects. When that
     * unloads something, it also retries every file whose `register` threw earlier.
     */
    public async handle(event: HmrUpdateEvent): Promise<void> {
        // seedcord dev replaces a reloaded plugin before any onHmr runs.
        // unload all of it before registering any of it because a route can move between plugins and files
        const lastGood = new Map(
            this.#replaced.map((attachment) => [attachment, this.#unload(this.#contributedBy(attachment).source).held])
        );
        await this.#reloadFiles(event);
        this.#registerReplaced(lastGood, event);
    }

    async #reloadFiles(event: HmrUpdateEvent): Promise<void> {
        const { file, affectedModules, type } = event;

        // a directory is never importable. its files arrive as their own create events
        if (type === 'createDir') return;

        const affected = affectedModules?.length ? affectedModules : [file];
        const freesNames = affected.some((candidate) => this.#fileToUnits.has(candidate));
        const retried = freesNames
            ? this.#blockedFiles
                  .values()
                  .filter((blocked) => blocked !== file)
                  .toArray()
            : [];

        if (type === 'delete' || type === 'deleteDir') {
            const deleted = new Set(this.#fileToUnits.get(file));
            this.#report('Unloaded', this.#unload(file).released.map(displayName), [file]);
            const importers = affected.filter((candidate) => candidate !== file);
            await this.#reload([...importers, ...retried], event, deleted);
        } else {
            await this.#reload([...affected, ...retried], event);
        }
    }

    #holds(file: string): boolean {
        if (this.#dir === undefined) return false;
        const { exclude = [] } = this.#options;
        return botFolder(this.#dir).holdsModule(file) && !exclude.some((skipped) => botFolder(skipped).holds(file));
    }

    #folderFiles(): ReturnType<typeof importFiles> | [] {
        if (this.#dir === undefined) return [];
        this.#options.logger.debug(paint.mute(this.#dir));
        return importFiles(this.#dir);
    }

    get #plugins(): PluginRegistry {
        return this.#options.host[HostPlugins];
    }

    get #attachments(): readonly Attachment[] {
        return this.#plugins.attachments;
    }

    #contributedBy(attachment: Attachment): { source: string; units: TUnit[] } {
        return contributedUnits(contributionOf(attachment), this.#options.is);
    }

    #registerContributed(attachment: Attachment): void {
        const { key, instance } = attachment;
        const { source, units } = this.#contributedBy(attachment);
        this.#register(source, units);
        // the startup warning must skip a contributed class that the bot's own folder also exports
        const held = new Set<unknown>(units);
        this.#plugins.recordLoaded(instance.contributes.filter((Class) => held.has(Class)));
        this.#loadedPlugins.set(key, instance);
    }

    // the attachments that seedcord dev replaced since this folder last registered their classes
    get #replaced(): Attachment[] {
        return this.#attachments.filter(({ key, instance }) => {
            // every key is here after load() because attach() throws once the bot starts
            const loaded = this.#loadedPlugins.get(key);
            return loaded !== undefined && loaded !== instance;
        });
    }

    #registerReplaced(lastGood: ReadonlyMap<Attachment, TUnit[]>, event: HmrUpdateEvent): void {
        for (const [attachment, units] of lastGood) {
            const { source } = this.#contributedBy(attachment);
            try {
                this.#registerContributed(attachment);
            } catch (error) {
                // the next save tries the new classes again because #loadedPlugins still holds the old plugin
                this.#hmrLogger.error(`Failed to register what ${paint.sky(source)} contributes`, error);
                this.#rollBack(source, units, event);
                continue;
            }
            this.#report('Reloaded', this.#fileToUnits.get(source)?.values().map(displayName).toArray() ?? [], [
                source
            ]);
        }
    }

    #isTracked(unit: TUnit): boolean {
        return this.#fileToUnits.values().some((units) => units.has(unit));
    }

    #unitsIn(imported: Record<string, unknown>): TUnit[] {
        return Object.values(imported).filter(this.#options.is);
    }

    async #reload(
        candidates: Iterable<string>,
        event: HmrUpdateEvent,
        deleted: ReadonlySet<TUnit> = new Set()
    ): Promise<void> {
        const files = [...new Set(candidates)].filter((file) => this.#holds(file));
        // unload everything first. if a class moved to another file in this save, loading it while the old file still has it registered throws a duplicate
        const lastGood = new Map(
            files.map((file) => [
                file,
                // what we roll back to if the new version throws. we skip the deleted file's stuff since the barrel can't import it anymore anyway
                this.#unload(file).held.filter((unit) => !deleted.has(unit))
            ])
        );

        const startedAt = Date.now();
        const names: string[] = [];
        const touched: string[] = [];

        for (const [file, units] of lastGood) {
            const loaded = await this.#load(file, units, event);
            if (loaded.length === 0) continue;

            names.push(...loaded);
            touched.push(file);
        }

        this.#report(event.type === 'create' ? 'Registered' : 'Reloaded', names, touched, Date.now() - startedAt);
    }

    // one line per save since one edit can reload every module that imports the file
    #report(verb: string, names: string[], files: string[], elapsedMs?: number): void {
        if (names.length === 0) return;

        const [only, ...others] = files;
        const from = only && others.length === 0 ? formatFilePath(only) : `${String(files.length)} files`;
        const timing = elapsedMs === undefined ? '' : ` ${paint.mute('in')} ${String(elapsedMs)}ms`;
        this.#hmrLogger.debug(`${verb} ${paint.sky.bold(names.join(', '))} from ${paint.mute(from)}${timing}`);
    }

    #unload(file: string): { held: TUnit[]; released: TUnit[] } {
        const held = [...(this.#fileToUnits.get(file) ?? [])];
        this.#fileToUnits.delete(file);
        this.#blockedFiles.delete(file);

        const released = held.filter((unit) => !this.#isTracked(unit));
        for (const unit of released) this.#options.unregister(unit);
        return { held, released };
    }

    async #load(file: string, lastGood: TUnit[], event: HmrUpdateEvent): Promise<string[]> {
        try {
            const units = this.#unitsIn(await importSaved(file));
            const registered = this.#register(file, units);
            const lost = lastGood.filter((unit) => !this.#isTracked(unit));
            if (lost.length > 0 && units.length === 0) this.#warnUnitsLost(file, lost);
            return registered.map(displayName);
        } catch (error) {
            const path = formatFilePath(file);
            this.#hmrLogger.error(`Failed to reload file: ${path}`, vitePluginThrew(error) ?? error);
        }

        this.#rollBack(file, lastGood, event);
        return [];
    }

    #warnUnitsLost(file: string, lost: TUnit[]): void {
        const names = paint.sky.bold(lost.map(displayName).join(', '));
        const path = paint.mute(formatFilePath(file));
        this.#hmrLogger.warn(
            `${paint.amber.bold('Unloaded')} ${names} because reloading ${path} didn't find them. If the file still exports them, restart dev.`
        );
    }

    // returns what it called register for, which excludes units another file already holds
    #register(file: string, units: TUnit[]): TUnit[] {
        const registered: TUnit[] = [];
        try {
            for (const unit of units) {
                if (!this.#isTracked(unit)) {
                    this.#options.register(unit, file);
                    this.#options.logger.utils.registration(displayName(unit), displayPath(file), undefined, 'trace');
                    registered.push(unit);
                }
                const tracked = this.#fileToUnits.get(file) ?? new Set();
                this.#fileToUnits.set(file, tracked.add(unit));
            }
            return registered;
        } catch (error) {
            // a failed register can leave part of the file registered, and the name it wanted may free up on a later save
            this.#unload(file);
            this.#blockedFiles.add(file);
            throw error;
        }
    }

    // the old classes go back because a typo shouldn't knock a handler out until the next good save
    // a db connection that a plugin opened for one is still open because they're the same objects
    #rollBack(file: string, lastGood: TUnit[], { rollback = true }: HmrUpdateEvent): void {
        if (!rollback || lastGood.length === 0) return;
        const path = paint.mute(formatFilePath(file));

        try {
            this.#register(file, lastGood);
            this.#hmrLogger.warn(`${paint.amber.bold('Rolled back')} ${path} to the last-good version`);
        } catch (error) {
            this.#hmrLogger.error(`Failed to roll back ${path}`, error);
        }
    }
}
