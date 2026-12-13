import type { BotColor } from '#src/Types/Colors';
import type { CustomIdMatcher } from './CustomId';
import type { EmojiConfig } from './EmojiMap';
import type { ErrorsConfig } from './Errors';
import type { KvDriver, KvTypes } from './Kv';
import type { LoggerConfig } from './LogSink';

// interactions, commands, services, bus subscribers

/**
 * Interaction handlers configuration.
 *
 * @typeParam Unhandled - Each transport sets `Unhandled` to its own handler class type.
 */
export interface InteractionsConfig<Unhandled = unknown> {
    /**
     * Path to dir containing interaction handlers. Skip it if the bot only runs the handlers that its
     * plugins contribute.
     */
    path?: string;
    /**
     * Component custom ids that seedcord ignores. seedcord checks each entry against the custom id
     * that Discord sends. A `CustomId` from `@seedcord/custom-id` works as an entry.
     */
    ignoreCustomIds?: CustomIdMatcher[];
    /**
     * Path to your interaction middleware folder. It can be a folder inside `path`. seedcord loads its
     * files as middleware only.
     */
    middlewares?: string;
    /**
     * Whether replies are ephemeral by default. A reply's own `ephemeral` overrides it. It doesn't
     * apply to error cards or notices.
     *
     * @defaultValue `true`
     */
    ephemeral?: boolean;
    /**
     * The handler class that answers an interaction without a handler of its own. An unhandled
     * autocomplete still answers with an empty list.
     *
     * @defaultValue a handler that replies "This doesn't do anything right now."
     */
    unhandled?: Unhandled;
}

/**
 * Slash commands and context menu commands
 */
export interface CommandsConfig {
    /**
     * Path to dir containing commands and context menus to register. Skip it if the bot only deploys
     * the commands that its plugins contribute.
     */
    path?: string;
    /**
     * Guilds that every `@RegisterCommand()` command deploys to. An empty list, or no key at
     * all, sends those commands to every server your bot is in.
     *
     * @example
     * ```ts
     * // one guild while you develop, global once you ship
     * guilds: Envapter.isDevelopment ? ['613425648685547541'] : []
     * ```
     */
    guilds?: string[];
}

/**
 * Application subscribers configuration
 */
export interface SubscribersConfig {
    /**
     * The folder that holds your own subscribers. seedcord loads them onto `core.bus`.
     */
    path: string;
}

/**
 * What `bot.events` takes.
 */
export interface EventsConfig {
    /**
     * Path to dir containing event handlers. Skip it if your only event code is middleware.
     */
    path?: string;
    /**
     * Path to your event middleware folder. It can be a folder inside `path`. seedcord loads its files
     * as middleware only.
     */
    middlewares?: string;
}

/**
 * Discord bot configuration
 */
export interface BotConfig {
    /**
     * Settings for your interaction handlers, like their folder and the default reply visibility. Skip
     * it if the defaults fit and your plugins contribute every handler.
     */
    interactions?: InteractionsConfig;

    /**
     * Settings for your commands, like their folder and the guilds they deploy to. Skip it if your
     * plugins contribute every command and they deploy globally.
     */
    commands?: CommandsConfig;

    /**
     * Emojis that don't have a file in your emojis folder. Each value is an emoji name loaded from your
     * application emojis, or a `[name, guildId]` tuple loaded from that guild (the guild needs the Guilds
     * intent). Run `seedcord codegen` after changing this to type the `Emojis` accessor.
     *
     * @see {@link EmojiConfig}
     * @see {@link Emojis}
     *
     * @example
     * ```ts
     * emojis: { ThumbsUp: 'thumbsup', Lol: ['lol_1', '1872389747982323426'] }
     * ```
     */
    emojis?: EmojiConfig;
}

interface BaseServerConfig {
    /**
     * The path that answers your host's health check. It answers 503 until every plugin's `ready()`
     * finishes, then 200, and 503 again once shutdown starts. `false` turns it off.
     *
     * @defaultValue `'/health'`
     */
    health?: `/${string}` | false;
    /**
     * The address people reach your bot at, like `https://bot.example.com`. A plugin builds links
     * to its own routes from it, like a webhook URL. Include the path if your host serves the bot
     * under one.
     */
    url?: string | URL;
}

interface ListeningServer extends BaseServerConfig {
    /**
     * Port the bot's web server listens on.
     *
     * @defaultValue `3000`
     */
    port?: number;
    /**
     * Network interface to listen on.
     *
     * @defaultValue every interface
     */
    host?: string;
    /**
     * The largest request body the server reads, in bytes. A larger one gets a 413.
     *
     * @defaultValue `1048576`
     */
    bodyLimit?: number;
}

interface MountedServer extends BaseServerConfig {
    /** `false` keeps the bot off every port. Your own server passes requests to `seedcord.fetch()`. */
    port: false;
    // your own server listens and reads the body
    host?: never;
    bodyLimit?: never;
}

/**
 * The bot's web server on node or bun. It answers the health path, plugin routes, and on an http
 * bot Discord's interactions.
 */
export type ServerConfig = ListeningServer | MountedServer;

/** Config for a bot that runs as a node or bun process. */
export interface ServerHostConfig extends Config {
    /**
     * The bot's web server.
     *
     * @defaultValue a server on port `3000` that answers `/health`
     * @example
     * ```ts
     * // listens on 8080 and answers the health check on /healthz
     * server: { port: 8080, health: '/healthz' }
     *
     * // keeps the bot off every port so your own server can pass it requests
     * server: { port: false }
     * ```
     */
    server?: ServerConfig;
}

/**
 * Settings for the messages the framework sends on unhandled errors.
 */
export interface NotificationsConfig {
    /**
     * Contact name shown in the generic unknown-error message.
     *
     * @defaultValue `'the developer'`
     */
    developerUsername?: string;
}

type DisposableKvDriver = KvDriver & (Disposable | AsyncDisposable);

interface KvField {
    /**
     * Where seedcord, plugins, and your handlers keep state. The default `MemoryDriver` loses
     * everything on restart. Pass a `KeyvDriver`, an `UnstorageDriver`, or your own driver to keep it.
     */
    kv?: DisposableKvDriver;
}

interface RegisteredKvField<TDriver extends DisposableKvDriver> {
    /** The driver you registered in {@link KvTypes}. */
    kv: TDriver;
}

type ConfigKv = KvTypes extends { driver: infer TDriver extends DisposableKvDriver }
    ? RegisteredKvField<TDriver>
    : KvField;

/** Main configuration object for Seedcord bot */
export interface Config extends ConfigKv {
    bot: BotConfig;

    /**
     * The folder that seedcord loads your bus subscribers from. Leave it
     * out if you don't have any.
     */
    subscribers?: SubscribersConfig;

    /**
     * Settings for how the framework renders errors and reports faults.
     */
    errors?: ErrorsConfig;

    /**
     * Accent and embed color applied to every `BuilderComponent` (embeds, containers).
     *
     * Omit for Discord's default color.
     */
    botColor?: BotColor;

    /**
     * Settings for framework-sent error notifications.
     */
    notifications?: NotificationsConfig;

    /**
     * User ids the `OwnerOnly` gate treats as bot owners.
     */
    ownerIds?: string[];

    /**
     * Logging level, sinks, and per-channel overrides. Omitted fields keep the transport's defaults.
     */
    logger?: LoggerConfig;

    /**
     * Set this when your platform kills the process on a shorter timer than seedcord's default.
     */
    lifecycle?: LifecycleConfig;
}

/** Timing settings for the coordinated shutdown sequence. */
export interface LifecycleConfig {
    /**
     * How long the whole shutdown may run, in milliseconds. Once it elapses seedcord skips
     * the phases it never reached and exits. A shutdown that interrupts a slow startup waits for
     * that startup out of the same budget.
     *
     * Set it below your platform's kill window, leaving three seconds for the log flush after the
     * phases. Kubernetes sends SIGKILL 30 seconds after SIGTERM by default, and `docker stop` waits 10.
     *
     * @defaultValue `25000`
     */
    shutdownDeadline?: number;
}
