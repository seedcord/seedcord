import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordTypeError } from '@seedcord/errors/internal';

import { defaultLevel, passesLevel } from './levels';
import { ObjectConsoleSink } from './ObjectConsoleSink';

import type { ILogSink, LogLevel, LogRecord, LoggerChannelId, LoggerConfig, LogSinkHandle } from '@seedcord/types';

interface CaptureEntry {
    readonly sink: ILogSink;
    readonly muteConsole: boolean;
}

interface Route {
    readonly level: LogLevel;
    readonly sinks: readonly ILogSink[];
}

// ObjectConsoleSink runs on any runtime. the node entry swaps in winston through setDefaultConsole
function objectConsoleSink(): ILogSink<'console'> {
    return new ObjectConsoleSink();
}

function sinksOf(
    consoleSink: ILogSink<'console'> | false,
    fileSink: ILogSink<'file'> | false,
    rest: readonly ILogSink[]
): ILogSink[] {
    return [consoleSink, fileSink, ...rest].filter((sink) => sink !== false);
}

function sinksIn(route: Route, channels: Map<LoggerChannelId, Route>): Set<ILogSink> {
    return new Set([route, ...channels.values()].flatMap(({ sinks }) => sinks));
}

function assertNoConsoleSink(where: string, sinks: readonly ILogSink[] = []): void {
    if (sinks.some((sink) => sink.kind === 'console')) {
        throw new SeedcordTypeError(SeedcordErrorCode.LoggerConsoleSinkInSinks, [where]);
    }
}

/**
 * Process-global router for every {@link LogRecord}.
 *
 * Resolves the channel and level floor at log time, then runs two layers: config sinks (replaced
 * wholesale by `configure`) and capture sinks (installed imperatively and left in place
 * by `configure`). A `console`-kind config sink is skipped while any capture requests `muteConsole`.
 */
export class LoggerChannelRegistry {
    private static _instance: LoggerChannelRegistry | null = null;

    private buildDefaultConsole = objectConsoleSink;
    private route = this.defaultRoute();
    private channels = new Map<LoggerChannelId, Route>();

    private nextCaptureId = 1;
    private readonly captures = new Map<number, CaptureEntry>();
    private readonly broken = new WeakSet<ILogSink>();
    private onSinkRun: (run: Promise<unknown>) => void = () => undefined;

    public static get instance(): LoggerChannelRegistry {
        return (this._instance ??= new LoggerChannelRegistry());
    }

    /**
     * Replaces the whole config layer. seedcord uses the default for each field you leave out.
     *
     * @throws A **SeedcordTypeError** when `sinks`, or a channel's `sinks`, holds a console sink.
     */
    public configure(config: LoggerConfig): void {
        // a bot without exactOptionalPropertyTypes can pass undefined for a channel
        const overrides = Object.entries(config.channels ?? {}).flatMap(([id, override]) =>
            override ? [[id, override] as const] : []
        );
        assertNoConsoleSink('sinks', config.sinks);
        for (const [id, override] of overrides) assertNoConsoleSink(`channels.${id}.sinks`, override.sinks);

        const consoleSink = config.console ?? this.buildDefaultConsole();
        const fileSink = config.file ?? false;
        const shared = config.sinks ?? [];
        const level = config.level ?? defaultLevel();

        const route: Route = { level, sinks: sinksOf(consoleSink, fileSink, shared) };
        const channels = new Map<LoggerChannelId, Route>();
        for (const [id, override] of overrides) {
            channels.set(id, {
                level: override.level ?? level,
                sinks: sinksOf(override.console ?? consoleSink, override.file ?? fileSink, [
                    ...shared,
                    ...(override.sinks ?? [])
                ])
            });
        }

        const retained = sinksIn(route, channels);
        // winston file handles close on dispose
        for (const sink of this.configSinks) {
            if (!retained.has(sink)) void sink.dispose?.();
        }
        this.route = route;
        this.channels = channels;
    }

    /** @internal */
    public setDefaultConsole(build: () => ILogSink<'console'>): void {
        this.buildDefaultConsole = build;
    }

    /** @internal the host keeps the request that logged open for each sink run */
    public trackSinkRuns(track: (run: Promise<unknown>) => void): void {
        this.onSinkRun = track;
    }

    public dispatch(record: LogRecord): void {
        const route = this.channels.get(record.channel) ?? this.route;
        if (!passesLevel(record.level, route.level)) return;

        const muted = this.isConsoleMuted();
        for (const sink of route.sinks) {
            if (muted && sink.kind === 'console') continue;
            this.emit(sink, record);
        }
        // eslint-disable-next-line unicorn/no-useless-spread -- snapshot so a capture installed mid-dispatch is skipped this pass
        for (const { sink } of [...this.captures.values()]) {
            this.emit(sink, record);
        }
    }

    private emit(sink: ILogSink, record: LogRecord): void {
        if (this.broken.has(sink)) return;

        try {
            this.onSinkRun(
                Promise.resolve(sink.onLog(record)).catch((error: unknown) => {
                    this.sinkFailed(sink, error);
                })
            );
        } catch (error: unknown) {
            this.sinkFailed(sink, error);
        }
    }

    private sinkFailed(sink: ILogSink, error: unknown): void {
        if (this.broken.has(sink)) return;
        this.broken.add(sink);
        // eslint-disable-next-line no-console -- console because the log pipeline is the thing that broke
        console.error(
            '[seedcord] a log sink threw, so seedcord stops writing to it for the rest of this process',
            error
        );
    }

    /** Installs a capture sink (the dev TUI, a remote drain). `configure` leaves it in place. */
    public installSink(sink: ILogSink, options?: { muteConsole?: boolean }): LogSinkHandle {
        const id = this.nextCaptureId++;
        this.captures.set(id, { sink, muteConsole: options?.muteConsole ?? false });
        const handle: LogSinkHandle = {
            dispose: () => void this.captures.delete(id),
            [Symbol.dispose]: () => handle.dispose()
        };
        return handle;
    }

    /** @internal shutdown awaits this before the process exits */
    public async close(): Promise<void> {
        await Promise.all([...this.configSinks].map(async (sink) => sink.dispose?.()));
    }

    /** @internal */
    public reset(): void {
        // dispose the config-layer sinks so a reset after a live install closes winston handles
        for (const sink of this.configSinks) void sink.dispose?.();
        this.buildDefaultConsole = objectConsoleSink;
        this.route = this.defaultRoute();
        this.channels = new Map();
        this.onSinkRun = () => undefined;
        this.captures.clear();
        this.nextCaptureId = 1;
    }

    private defaultRoute(): Route {
        return { level: defaultLevel(), sinks: [this.buildDefaultConsole()] };
    }

    private get configSinks(): Set<ILogSink> {
        return sinksIn(this.route, this.channels);
    }

    private isConsoleMuted(): boolean {
        for (const entry of this.captures.values()) {
            if (entry.muteConsole) return true;
        }
        return false;
    }
}
