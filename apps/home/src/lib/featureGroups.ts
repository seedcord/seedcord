import { PRODUCTION_SITES } from '@seedcord/brand';
import { GUIDE } from '@seedcord/ui/site';
import {
    Activity,
    AppWindow,
    AtSign,
    BadgeCheck,
    Blocks,
    Binary,
    Boxes,
    Bot,
    Cable,
    CalendarClock,
    Cloud,
    Component,
    Database,
    FileCode2,
    FilePlus2,
    FlaskConical,
    FolderInput,
    GalleryHorizontalEnd,
    Gauge,
    GitMerge,
    Globe,
    HardDrive,
    HeartPulse,
    Hourglass,
    ImageUp,
    Inbox,
    KeyRound,
    Languages,
    Layers,
    Leaf,
    ListTree,
    Lock,
    MessageSquareWarning,
    MousePointerClick,
    PackageOpen,
    PackagePlus,
    Plug,
    Puzzle,
    Radio,
    RadioTower,
    RefreshCw,
    Route,
    Rss,
    ScrollText,
    Server,
    ShieldAlert,
    ShieldCheck,
    Signpost,
    SlidersHorizontal,
    Smile,
    Sparkles,
    SpellCheck,
    Split,
    SquareTerminal,
    TimerReset,
    UserRoundKey,
    Variable,
    WandSparkles,
    Waypoints,
    Webhook
} from 'lucide-react';

import type { LucideIcon } from 'lucide-react';

export type Accent = 'flesh' | 'rind';

export interface FeatureRow {
    icon: LucideIcon;
    label: string;
    gloss: string;
    href: string;
}

export interface FeatureGroup {
    area: string;
    accent: Accent;
    rows: FeatureRow[];
}

const guide = (path: string): string => GUIDE.page(`/${path}`);

export const FEATURE_GROUPS: FeatureGroup[] = [
    {
        area: 'Commands',
        accent: 'flesh',
        rows: [
            {
                icon: Waypoints,
                label: 'decorator routing',
                gloss: '@SlashRoute, @ButtonRoute and more bind handlers at startup',
                href: guide('commands')
            },
            {
                icon: ListTree,
                label: 'subcommand routing',
                gloss: 'subcommands and groups, routed by name',
                href: guide('commands/subcommands')
            },
            {
                icon: SlidersHorizontal,
                label: 'typed slash options',
                gloss: 'accessors generated from your command definitions',
                href: guide('commands/options')
            },
            {
                icon: Sparkles,
                label: 'typed autocomplete',
                gloss: 'a handler per option, and a missing one fails to compile',
                href: guide('commands/autocomplete')
            },
            {
                icon: AtSign,
                label: 'command mentions',
                gloss: 'renders </route:id> once Discord assigns the id',
                href: guide('commands/mentions')
            },
            {
                icon: Smile,
                label: 'emojis',
                gloss: 'typed from your emojis folder, resolved at startup',
                href: guide('tooling/emojis')
            }
        ]
    },
    {
        area: 'Components & replies',
        accent: 'rind',
        rows: [
            {
                icon: Component,
                label: 'Components V2',
                gloss: 'buttons, overflow menus and more, routed by customId',
                href: guide('components')
            },
            {
                icon: KeyRound,
                label: 'typed customIds',
                gloss: 'pack fields into 100 characters, decode them typed',
                href: guide('components/custom-ids')
            },
            {
                icon: MousePointerClick,
                label: 'context menus',
                gloss: 'user and message commands',
                href: guide('commands/context-menus')
            },
            {
                icon: Split,
                label: 'multi-route handlers',
                gloss: 'one class serves several routes, narrowed by this.match',
                href: guide('commands/one-handler')
            },
            {
                icon: MessageSquareWarning,
                label: 'getConfirmation',
                gloss: 'an ephemeral confirm, resolves to a boolean',
                href: guide('components/confirm')
            },
            {
                icon: GalleryHorizontalEnd,
                label: 'pagination',
                gloss: 'each nav button encodes its page, so a restart keeps working',
                href: guide('components/pagination')
            }
        ]
    },
    {
        area: 'Events',
        accent: 'flesh',
        rows: [
            { icon: Radio, label: 'event handlers', gloss: 'body typed to the exact event', href: guide('events') },
            {
                icon: Inbox,
                label: 'webhook events',
                gloss: 'installs and purchases that Discord posts to your bot',
                href: guide('events/webhook-events')
            },
            {
                icon: RadioTower,
                label: 'event emitter',
                gloss: 'event names and payloads typed together',
                href: PRODUCTION_SITES.docs.page('/packages/event-emitter/latest')
            },
            {
                icon: Hourglass,
                label: 'typed waitFor',
                gloss: 'await a single typed event inline',
                href: guide('events/bus')
            },
            {
                icon: Rss,
                label: 'pub/sub bus',
                gloss: 'framework events publish on default keys',
                href: guide('events/bus')
            },
            {
                icon: GitMerge,
                label: 'middleware',
                gloss: 'runs before your handler, typed the same way',
                href: guide('events/middleware')
            }
        ]
    },
    {
        area: 'Guards & failures',
        accent: 'rind',
        rows: [
            {
                icon: ShieldCheck,
                label: 'permission & role gates',
                gloss: 'checked before the handler runs',
                href: guide('checks/permissions')
            },
            {
                icon: Blocks,
                label: 'composable gates',
                gloss: 'stack them with and, or',
                href: guide('checks/combining')
            },
            {
                icon: TimerReset,
                label: 'cooldowns',
                gloss: 'scoped per user, guild or channel',
                href: guide('checks/cooldown')
            },
            {
                icon: Gauge,
                label: 'rate limiter',
                gloss: 'a sliding window per key',
                href: guide('checks/rate-limiter')
            },
            {
                icon: ShieldAlert,
                label: 'errors',
                gloss: 'Notice refuses, Fault reports, Silence just stops',
                href: guide('replying/throwing')
            }
        ]
    },
    {
        area: 'Runtime',
        accent: 'flesh',
        rows: [
            {
                icon: HeartPulse,
                label: 'lifecycle',
                gloss: 'phased startup and shutdown',
                href: guide('plugins/lifecycle')
            },
            {
                icon: ScrollText,
                label: 'logger',
                gloss: 'named channels, levels and sinks',
                href: guide('built-ins/logging')
            },
            {
                icon: Globe,
                label: 'web server',
                gloss: 'a health check, pages and plugin routes on one port',
                href: guide('build/server')
            },
            {
                icon: AppWindow,
                label: 'web pages',
                gloss: 'Vite pages from client/, with any framework',
                href: guide('writing-plugins/web-requests')
            },
            {
                icon: Webhook,
                label: 'webhook reporters',
                gloss: 'faults posted to a Discord webhook',
                href: guide('replying/reporting')
            },
            {
                icon: Variable,
                label: 'typed env',
                gloss: 'envapt reads .env, your shell and Worker bindings',
                href: guide('build/env')
            },
            {
                icon: HardDrive,
                label: 'kv store',
                gloss: 'typed records that expire, in memory or on a Keyv or unstorage driver',
                href: guide('built-ins')
            }
        ]
    },
    {
        area: 'Tooling',
        accent: 'rind',
        rows: [
            {
                icon: PackagePlus,
                label: 'create seedcord',
                gloss: 'answers a few questions, writes the project',
                href: guide('first-bot')
            },
            {
                icon: Bot,
                label: 'ready for agents',
                gloss: 'AGENTS.md, a skill and llms.txt',
                href: guide('#building-with-a-coding-agent')
            },
            {
                icon: SquareTerminal,
                label: 'seedcord dev',
                gloss: 'a full-screen dev terminal',
                href: guide('tooling/dev')
            },
            {
                icon: Lock,
                label: 'one dev session per app',
                gloss: 'a second seedcord dev on the same app stops and points at the first',
                href: guide('tooling/dev')
            },
            {
                icon: RefreshCw,
                label: 'hot reload',
                gloss: 'Vite HMR swaps changed modules, the gateway keeps its connection',
                href: guide('tooling/hot-reload')
            },
            {
                icon: Cable,
                label: 'dev tunnel',
                gloss: 'opens cloudflared and points Discord at it',
                href: guide('tooling/tunnel')
            },
            {
                icon: FileCode2,
                label: 'codegen',
                gloss: 'writes the types for your commands and config',
                href: guide('tooling/codegen')
            },
            {
                icon: FilePlus2,
                label: 'file templates',
                gloss: 'writes new files from your own Handlebars templates',
                href: guide('tooling/make')
            },
            {
                icon: WandSparkles,
                label: 'seedcord commands',
                gloss: 'deploy, list and clean up your commands on Discord',
                href: guide('tooling/commands')
            },
            {
                icon: ImageUp,
                label: 'seedcord emojis',
                gloss: "upload, list, download and delete your app's emojis from the terminal",
                href: guide('tooling/emojis')
            },
            {
                icon: FlaskConical,
                label: 'testing',
                gloss: 'test your whole bot in Vitest, on a fake Discord with servers and DMs',
                href: guide('tooling/testing')
            },
            {
                icon: SpellCheck,
                label: 'eslint rules',
                gloss: 'flags payloads Discord rejects before you send them',
                href: guide('tooling/lint')
            }
        ]
    },
    {
        area: 'Build',
        accent: 'flesh',
        rows: [
            {
                icon: Puzzle,
                label: 'Vite plugins',
                gloss: 'any Vite plugin, in dev and in the build',
                href: guide('build/vite-plugins')
            },
            {
                icon: Layers,
                label: '.env modes',
                gloss: 'ENV=staging loads your .env.staging files',
                href: guide('build/env')
            },
            {
                icon: FolderInput,
                label: 'data files',
                gloss: 'listed folders ship inside the build',
                href: guide('build/data-files')
            },
            {
                icon: Server,
                label: 'Node or Bun',
                gloss: 'one bundle you start with node or bun',
                href: guide('build/server')
            },
            {
                icon: Binary,
                label: 'Bun binary',
                gloss: 'the build prints the compile command',
                href: guide('build/server')
            },
            {
                icon: Cloud,
                label: 'Cloudflare Workers',
                gloss: 'an http bot builds into a worker',
                href: guide('build/workers')
            },
            {
                icon: PackageOpen,
                label: 'npm package',
                gloss: 'publish your bot for anyone to install and start',
                href: guide('build/package')
            },
            {
                icon: Route,
                label: 'inside your server',
                gloss: 'a Hono or Next.js route calls bot.fetch()',
                href: guide('build/embed')
            }
        ]
    },
    {
        area: 'Plugins',
        accent: 'rind',
        rows: [
            {
                icon: Plug,
                label: 'typed plugins',
                gloss: 'attach once, codegen types it on core',
                href: guide('plugins')
            },
            {
                icon: Signpost,
                label: 'web routes',
                gloss: 'a plugin answers requests with fetch()',
                href: guide('writing-plugins/web-requests')
            },
            {
                icon: Boxes,
                label: 'plugin classes',
                gloss: 'a plugin ships commands, handlers, or any other class',
                href: guide('writing-plugins/contributing')
            },
            {
                icon: Languages,
                label: 'i18n',
                gloss: "replies and commands in each user's language",
                href: guide('plugins/i18n')
            },
            {
                icon: CalendarClock,
                label: 'Tasks',
                gloss: 'cron jobs and scheduled tasks',
                href: guide('plugins/tasks')
            },
            {
                icon: UserRoundKey,
                label: 'OAuth',
                gloss: 'Discord login, and calls to Discord as that user',
                href: guide('plugins/oauth')
            },
            {
                icon: BadgeCheck,
                label: 'Linked Roles',
                gloss: 'server roles from values your bot has',
                href: guide('plugins/linked-roles')
            },
            {
                icon: Activity,
                label: 'OpenTelemetry',
                gloss: 'traces, metrics, and logs for any otel backend',
                href: guide('plugins/otel')
            },
            {
                icon: Leaf,
                label: 'Mongoose',
                gloss: 'MongoDB, services typed by key',
                href: guide('plugins/mongoose')
            },
            {
                icon: Database,
                label: 'Kysely',
                gloss: 'SQLite, Postgres, or MySQL, queries typed off your schema',
                href: guide('plugins/kysely')
            }
        ]
    }
];
