import type { ILogger } from './ILogger';
import type { Except, LiteralUnion, Promisable } from 'type-fest';

/** Severity of a log record, highest to lowest. */
export type LogLevel = keyof ILogger;

/** Channels the framework logs on. They're reserved as well */
export type FrameworkChannel =
    | 'default'
    | 'bot'
    | 'server'
    | 'lifecycle'
    | 'interactions'
    | 'events'
    | 'commands'
    | 'subscribers'
    | 'errors'
    | 'gates'
    | 'plugins'
    | 'hmr'
    | 'cli'
    | 'tsc';

/** A log channel. */
export type LoggerChannelId = LiteralUnion<FrameworkChannel, string>;

/** A single log entry the core builds and passes to every sink. */
export interface LogRecord {
    level: LogLevel;
    message: string;
    label: string;
    channel: LoggerChannelId;
    timestamp: number;
    /** The `...args` after the message, unformatted. */
    args?: unknown[];
}

type LogSinkKind = 'console' | 'file' | 'capture';

/** A destination for log records. */
export interface ILogSink<Kind extends LogSinkKind = LogSinkKind> {
    /**
     * A `'console'` sink stops getting records while a capture sink that mutes the console is installed,
     * like the dev terminal's. `'file'` and `'capture'` sinks keep getting them.
     */
    readonly kind: Kind;
    /** Can be async. seedcord doesn't await it, and an edge bot keeps the request open until it finishes. */
    onLog(record: LogRecord): unknown;
    /**
     * Runs when a later logger config doesn't include this sink. It also runs when a node bot shuts down. Close
     * a file handle or a connection here. Shutdown waits for a returned promise before the process exits.
     */
    dispose?(): Promisable<void>;
}

interface DefaultSinks {
    /** `false` turns the console off. A console sink of your own replaces seedcord's. */
    console?: false | ILogSink<'console'>;
    /** A node bot writes a log file in development. `false` turns it off. A file sink of your own replaces seedcord's. */
    file?: false | ILogSink<'file'>;
}

interface ChannelOverride extends DefaultSinks {
    level?: LogLevel;
    /** Extra destinations for this channel. It still writes to the top-level ones. */
    sinks?: ILogSink[];
}

// an index signature without Partial keeps undefined out of the values Object.entries returns
type ChannelOverrides<Override> = Partial<Record<FrameworkChannel, Override>> & Record<string, Override>;

/** Global logger configuration. Passing it full-replaces the config layer. */
export interface LoggerConfig extends DefaultSinks {
    /** Global floor. Defaults from the environment. */
    level?: LogLevel;
    /**
     * Sinks seedcord writes to on top of the console and the log file. To replace seedcord's console sink, pass
     * yours as `console`. A console sink in this list throws.
     */
    sinks?: ILogSink[];
    /** Quiets a noisy channel or sends one channel somewhere extra. A channel's `console` and `file` apply to that channel only. */
    channels?: ChannelOverrides<ChannelOverride>;
}

/** The logger config on Cloudflare Workers. It doesn't accept `file` because the file sink needs node. */
export type EdgeLoggerConfig = Except<LoggerConfig, 'file' | 'channels', { requireExactProps: true }> & {
    channels?: ChannelOverrides<Except<ChannelOverride, 'file', { requireExactProps: true }>>;
};

/** Handle returned by `installSink`. It works with `using` since it's Disposable. */
export interface LogSinkHandle {
    dispose(): void;
    [Symbol.dispose](): void;
}
