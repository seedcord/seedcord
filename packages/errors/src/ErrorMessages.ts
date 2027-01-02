import { PRODUCTION_SITES } from '@seedcord/brand';

import { SeedcordErrorCode } from './ErrorCodes';
import {
    clientDirProblems,
    deployFix,
    emojiFileProblems,
    listedFolderProblems,
    loginNeededBecause,
    placeText,
    token,
    vitePluginFix
} from './messageParts';
import { allOf, capitalized, counted, isOne, oneOf, quoted, reasonThen, sentence } from './messageText';
import { paint } from './palette';

import type { LoginNeededReason, VitePluginPlace } from './messageParts';

/** @internal */
const messages = {
    [SeedcordErrorCode.ConfigEmojiUnresolved]: (count: number) =>
        `${paint.iris(count)} configured emojis could not be resolved. Each one is listed below.`,
    [SeedcordErrorCode.ConfigEmojiInvalid]: (key: string) =>
        `The emoji ${paint.sky(key)} in ${paint.bold('bot.emojis')} has a value seedcord cannot read. Set it to the emoji's name, or to a ${paint.bold('[name, guildId]')} pair for a guild emoji.`,
    [SeedcordErrorCode.ConfigEmojiNotFound]: (key: string, name: string, where: string, fix: string) =>
        `The emoji ${paint.sky(key)} points at ${paint.bold(name)}, but ${where} doesn't have an emoji with that name. ${fix}`,
    [SeedcordErrorCode.ConfigEmojiSourceUnreadable]: (
        key: string,
        name: string,
        where: string,
        reason: string,
        fix: string
    ) =>
        `Could not read the emojis in ${where} to resolve ${paint.sky(key)} (${paint.bold(name)}). ${reasonThen(reason, fix)}`,
    [SeedcordErrorCode.ConfigWebhookNotFound]: (envKey: string) =>
        `Discord can't find a webhook at the URL in ${paint.bold(envKey)}. Someone deleted it, or the id or token in the URL is wrong. Create a webhook and copy its URL.`,
    [SeedcordErrorCode.ConfigMissingEnv]: (name: string, whereToFindIt?: string) =>
        `${paint.bold(name)} is not set.${whereToFindIt ? ` ${whereToFindIt}` : ''} Add it to your environment or your .env file.`,
    [SeedcordErrorCode.ConfigInvalidEnv]: (name: string, expected: string, why?: string) =>
        `${paint.bold(name)} has a value seedcord cannot use.${why ? ` ${why}` : ''} Set it to ${expected}.`,
    [SeedcordErrorCode.MissingGuildsIntent]: (commands: readonly string[]) =>
        `Add GatewayIntentBits.Guilds to clientOptions.intents. Without it discord.js doesn't cache any guild, so interaction.guild is null inside the ${isOne(commands.length) ? 'command' : 'commands'} ${allOf.format(commands.map((name) => paint.sky(name)))}.`,
    [SeedcordErrorCode.UnsupportedRuntimeVersion]: (runtime: string, required: string, running: string) =>
        `seedcord requires ${runtime} ${required}, but this process runs ${running}. Upgrade ${runtime} before starting the bot.`,
    [SeedcordErrorCode.ConfigEdgeRestSweeper]: (key: string) =>
        `Remove ${paint.sky(`bot.restOptions.${key}`)} from your edge config. A sweeper interval starts a timer at the worker's global scope, where workerd throws.`,
    [SeedcordErrorCode.PortInUse]: (port: number, setting: string, configFile?: string) =>
        `Another process already listens on port ${port}. Stop it, or set ${paint.bold(setting)} in ${configFile ? paint.path(configFile) : 'your Seedcord config'} to a free port.`,
    [SeedcordErrorCode.ConfigEmojiFileUnusable]: (file: string, problem: keyof typeof emojiFileProblems) =>
        `${paint.path(file)} can't be an emoji. ${emojiFileProblems[problem]}`,
    [SeedcordErrorCode.ConfigEmojiFolderInvalid]: (count: number) =>
        `Your emojis folder has ${paint.iris(count)} problems. Each one is listed below.`,

    [SeedcordErrorCode.LifecycleTaskChangeRejected]: (action: 'add' | 'remove', startup: 'running' | 'finished') =>
        `${startup === 'running' ? 'Startup is running, so its tasks cannot change.' : 'Startup already finished, so this task would never run.'} ${action === 'add' ? 'Add' : 'Remove'} startup tasks before you call ${paint.bold('start()')}.`,
    [SeedcordErrorCode.LifecycleUnknownPhase]: (phase: unknown) =>
        `${paint.sky(String(phase))} is not a lifecycle phase. Pass a member of ${paint.bold('StartupPhase')} or ${paint.bold('ShutdownPhase')}.`,
    [SeedcordErrorCode.LifecyclePhaseFailures]: (phase: string, failures: number) =>
        `${counted(failures, 'task', 'tasks')} failed in the ${phase} phase. Each one is listed below.`,
    [SeedcordErrorCode.LifecycleTaskTimeout]: (taskName: string, timeout: number) =>
        `Task "${taskName}" timed out after ${timeout}ms. Check what it waits on, or give it a longer timeout.`,
    [SeedcordErrorCode.LifecycleRestartAfterFailure]: () =>
        'Startup failed, so this host cannot start again. Construct a new instance.',
    [SeedcordErrorCode.LifecycleInvalidTimeout]: (setting: string, value: number) =>
        `${paint.bold(setting)} is ${value}. Pass a positive number of milliseconds, or leave it out for the default.`,

    [SeedcordErrorCode.CoreSingletonViolation]: () =>
        'Seedcord can only be constructed once per process. Use the instance you already have.',
    [SeedcordErrorCode.CorePluginAfterInit]: () =>
        'Cannot attach a plugin once the bot has started. Attach every plugin before start(), or before the first request on an edge bot.',
    [SeedcordErrorCode.CorePluginKeyExists]: (key: string) =>
        `A plugin is already attached at ${paint.sky(key)}. Attach this one under another key.`,
    [SeedcordErrorCode.CoreBotRoleMissing]: (guildId?: string) =>
        `The role cache of ${guildId ? `guild ${paint.sky(guildId)}` : 'this guild'} doesn't have a role for the bot. discord.js fills that cache through the Guilds intent, so check that clientOptions.intents includes GatewayIntentBits.Guilds.`,
    [SeedcordErrorCode.CoreImportFailed]: (file: string, reason: string) =>
        `Could not import ${paint.path(file)}. ${sentence(reason)}`,
    [SeedcordErrorCode.CoreVitePluginThrew]: (
        plugin: string,
        place: VitePluginPlace,
        configFile: string,
        reason: string
    ) =>
        place.hook === undefined
            ? `${paint.sky(plugin)} in ${paint.path(configFile)} failed when seedcord called ${paint.bold('vitePlugins')}. ${reasonThen(reason, 'Check that the package is installed and that its import resolves.')}`
            : `The Vite plugin ${paint.sky(plugin)} from ${paint.bold('vitePlugins')} in ${paint.path(configFile)} threw ${placeText(place.hook, place.loading)}. ${reasonThen(reason, vitePluginFix(place))}`,
    [SeedcordErrorCode.CorePathUnreadable]: (path: string, reason: string) =>
        `Could not read ${paint.path(path)}. ${reasonThen(reason, 'Check that it exists and that this process can read it.')}`,
    [SeedcordErrorCode.CorePathOutsideRoot]: (path: string, root: string) =>
        `${paint.path(path)} is outside ${paint.bold('root')} (${paint.path(root)}). ${paint.bold('seedcord build')} bundles only the files under ${paint.bold('root')}. Move it under ${paint.bold('root')}, or set ${paint.bold('root')} in seedcord.config.ts to a folder that holds it.`,
    [SeedcordErrorCode.CoreDirectoryRootUnknown]: (dir: string) =>
        `${paint.path(dir)} is relative to ${paint.bold('root')}, but nothing set ${paint.bold('root')} in this process. The ${paint.bold('seedcord')} CLI sets it, but a plain script or a test doesn't. Pass an absolute path instead, like ${paint.sky(`resolve(import.meta.dirname, '${dir}')`)}. If you ran a file from your build folder, run ${paint.path('index.mjs')} from that folder instead.`,
    [SeedcordErrorCode.CoreDirectoryNotBuilt]: (dir: string, root: string) =>
        `${paint.path(dir)} isn't in this build of your bot because it wasn't a folder under ${paint.bold('root')} (${paint.path(root)}) when it was built, and ${paint.bold('files')} didn't list it. Create the folder, then run ${paint.bold('seedcord build')} or your tests again.`,
    [SeedcordErrorCode.CoreDirectoryNotListed]: (dir: string) =>
        `${paint.bold('readFiles')} was called on ${paint.path(dir)}, which is outside every folder that ${paint.bold('files')} lists in seedcord.config.ts. ${paint.bold('seedcord build')} bundles non-code files from only those folders. Add it to ${paint.bold('files')}, like ${paint.sky("files: ['./locales']")}.`,
    [SeedcordErrorCode.CoreDirectorySkipped]: (dir: string) =>
        `${paint.path(dir)} is in a folder ${paint.bold('seedcord build')} skips, so its files aren't in a built bot. The build skips dot-folders, node_modules, outDir, the logs folder beside seedcord.config.ts, and project files like package.json. Move the files to a folder outside those.`,
    [SeedcordErrorCode.CoreKvKeysUnsupported]: () =>
        `${paint.bold('collection.entries()')} reads the key list of the Keyv store in ${paint.bold('config.kv')}, but that store can't list its keys. Cache adapters like ${paint.bold('@keyv/memcache')} never can. Pass an adapter that can, like ${paint.bold('@keyv/redis')} or ${paint.bold('@keyv/sqlite')}.`,
    [SeedcordErrorCode.CoreKvDriverFailed]: (operation: 'read' | 'write' | 'delete' | 'list', key: string) =>
        `The driver in ${paint.bold('config.kv')} failed to ${operation} ${paint.sky(key)}. Check that the storage it connects to is reachable.`,
    [SeedcordErrorCode.CoreKvUnserializable]: (key: string, reason: string) =>
        `The record for ${paint.sky(key)} can't be stored because ${paint.bold('JSON.stringify')} threw: ${reason}. ${paint.bold('config.kv')} stores every record as JSON. Remove the circular reference, or convert the value to a type that JSON supports, like a ${paint.bold('bigint')} to a string.`,
    [SeedcordErrorCode.CoreKvUnparsable]: (key: string, reason: string) =>
        `seedcord can't read the record under ${paint.sky(key)} because it isn't valid JSON: ${reason}. Another process may have been writing it, or something else stored text under that key. With unstorage 2's fs driver, pass ${paint.sky('atomic: true')} to ${paint.bold('fsDriver')} so a reader never sees a half-written file. On Windows, use ${paint.bold('KeyvDriver')} over SQLite instead, because the fs driver's rename fails while the file is open. If something else stores text there, give it its own storage or prefix.`,
    [SeedcordErrorCode.CoreKvNotARecord]: (key: string) =>
        `The value under ${paint.sky(key)} is JSON, but not a record that a kv collection wrote. Something other than seedcord writes to that key. Give the other writer its own storage or prefix, then remove the value with the collection's ${paint.bold('delete()')}.`,
    [SeedcordErrorCode.CoreKvTtlInvalid]: (key: string, ttlMs: number) =>
        `The ttl for ${paint.sky(key)} is ${paint.iris(ttlMs)}, which JSON can't store. Pass a finite number of milliseconds, or leave the ttl out to keep the record until you delete it.`,
    [SeedcordErrorCode.CoreKvUpdateContended]: (key: string, attempts: number) =>
        `${paint.bold('update()')} tried ${paint.iris(attempts)} times to change ${paint.sky(key)}, and another process wrote it first every time. Too many processes or isolates update this key at once. Spread the writes over more keys, like one record per user.`,
    [SeedcordErrorCode.CoreKvTableNameInvalid]: (table: string) =>
        `${paint.bold('D1Driver')} can't use ${paint.sky(JSON.stringify(table))} as a table name because it writes the name into its SQL. Use a name that starts with a letter or _ and holds only letters, digits, and _, like ${paint.sky("'staging_kv'")}. D1 keeps the sqlite_ and _cf_ prefixes for itself.`,
    [SeedcordErrorCode.CoreRestRouteUnavailable]: () =>
        `seedcord can't build the route for an ${paint.bold('aroundRest')} event. It reads the route from ${paint.bold('REST.generateRouteData')}, and the installed ${paint.bold('@discordjs/rest')} changed it. On a gateway bot, install the ${paint.bold('discord.js')} version that your seedcord release depends on. On an http bot, install the ${paint.bold('@discordjs/rest')} version that ${paint.bold('@seedcord/http')} depends on.`,
    [SeedcordErrorCode.CoreBotMemberMissing]: (guildId: string) =>
        `The member cache of guild ${paint.sky(guildId)} doesn't hold the bot's member, so seedcord can't read the bot's permissions there. If ${paint.bold('clientOptions.makeCache')} limits ${paint.bold('GuildMemberManager')}, keep the bot's member with ${paint.sky('keepOverLimit: (member) => member.id === member.client.user.id')}.`,
    [SeedcordErrorCode.CoreBuiltModuleRanDirectly]: () =>
        `A module from your build read its path from ${paint.bold('import.meta')}, but nothing set that path because ${paint.path('index.mjs')} didn't run first. Run ${paint.path('index.mjs')} instead of the module, like ${paint.bold('node dist/index.mjs')}.`,
    [SeedcordErrorCode.CorePluginOutsideAttach]: (plugin: string, member: 'this.kv' | 'this.around()') =>
        `${paint.bold(plugin)} used ${paint.bold(member)} on an instance that ${paint.bold('attach()')} didn't build. ${paint.bold(member)} needs the plugin's attach key, which only ${paint.bold('attach()')} gives it. Attach the class with ${paint.bold(`seedcord.attach('key', ${plugin})`)}.`,
    [SeedcordErrorCode.CorePluginMemberReserved]: (member: string, plugin: string) =>
        `${plugin} uses ${paint.sky(member)} in ${paint.bold('dispatchMembers')}, but seedcord already uses that name on handlers, gates, or error cards. Rename the key in the plugin.`,
    [SeedcordErrorCode.CorePluginMemberThrew]: (member: string, plugin: string, reason: string) =>
        `${plugin} threw from its ${paint.bold('dispatchMembers')} function ${paint.sky(member)}, so the handler didn't run. ${sentence(reason)} Fix ${paint.sky(member)} in the plugin, or catch the error inside it.`,
    [SeedcordErrorCode.CorePluginAttachedTwice]: (
        plugin: string,
        firstKey: string,
        secondKey: string,
        shared: 'dispatchMembers' | 'contributes'
    ) =>
        `${paint.bold(plugin)} is attached at both ${paint.sky(firstKey)} and ${paint.sky(secondKey)}, and both copies would add the same ${paint.bold(shared)} list. Attach it once.`,
    [SeedcordErrorCode.CorePluginFetchReadBody]: (plugin: string, path: string) =>
        `${plugin} read or locked the body of a request to ${paint.path(path)} without answering it. The steps after it can't read that body again. Check the path in ${paint.bold('fetch')} before you touch the body.`,
    [SeedcordErrorCode.CoreServerUrlUnset]: () =>
        `A plugin or your code read ${paint.bold('core.url')}, but ${paint.bold('server.url')} isn't set. Add ${paint.bold("server: { url: 'https://your-bot.example.com' }")} to the config you pass to ${paint.bold('new Seedcord()')}, with the address people reach your bot at.`,
    [SeedcordErrorCode.CoreServerUrlInvalid]: (url: string) =>
        `${paint.bold('server.url')} is ${paint.path(url)}, which isn't an http or https address. Write the whole address, like ${paint.path('https://your-bot.example.com')}.`,
    [SeedcordErrorCode.CorePluginOfNotContributed]: (plugin: string, className: string) =>
        `${paint.bold(`${plugin}.of()`)} got a ${paint.sky(className)}, but ${paint.sky(className)} isn't in the ${paint.bold('contributes')} list of any plugin on that bot. Add the class to your plugin's ${paint.bold('contributes')}, and attach the plugin to the bot that ${paint.bold('core')} points to.`,
    [SeedcordErrorCode.CorePluginOfOtherPlugin]: (plugin: string, className: string, contributor: string) =>
        `${paint.bold(`${plugin}.of()`)} got a ${paint.sky(className)}, but ${paint.sky(contributor)} lists ${paint.sky(className)} in its ${paint.bold('contributes')}. Call ${paint.bold(`${contributor}.of()`)}, or move ${paint.sky(className)} to the ${paint.bold('contributes')} list of ${paint.sky(plugin)}.`,
    [SeedcordErrorCode.CorePluginKeyUnattached]: (key: string) =>
        `A contributed class points at ${paint.sky(key)}, but the bot doesn't have a plugin attached there. This is a bug in seedcord.`,
    [SeedcordErrorCode.CorePluginAroundThrew]: (plugin: string, hook: string, reason: string) =>
        `${plugin} threw from its ${paint.bold(hook)} hook. ${sentence(reason)} Catch the error inside the hook. This error came from the hook's own code because an error from ${paint.bold('next()')} never gets this code.`,
    [SeedcordErrorCode.CorePluginAroundNext]: (
        plugin: string,
        hook: string,
        mistake: 'never called next()' | 'called next() twice' | "didn't wait for next()"
    ) =>
        `The ${paint.bold(hook)} hook of ${plugin} ${mistake}. Call ${paint.bold('next()')} exactly once, and await it before the hook returns.`,
    [SeedcordErrorCode.CorePluginGroupTaken]: (head: string, key: string) =>
        `${paint.bold(head)} is already taken on this bot, so ${paint.sky(key)} cannot nest under it. Pick another group name.`,
    [SeedcordErrorCode.CorePluginKeyMalformed]: (key: string, reason: string) =>
        `${paint.sky(key)} ${reason} Write a group and a plugin name with one dot between them, like 'services.users'.`,
    [SeedcordErrorCode.CorePluginFromOtherCore]: (plugin: string) =>
        `${paint.sky(plugin)} doesn't extend the ${paint.bold('Plugin')} class your bot uses. That usually means two copies of ${paint.bold('@seedcord/core')} are installed. Update the plugin and your ${paint.bold('@seedcord')} packages to versions that need the same ${paint.bold('@seedcord/core')}. Your package manager can list each installed copy and the package that pulled it in.`,
    [SeedcordErrorCode.CorePluginScopeMismatch]: (plugin: string, axis: string, declared: string, host: string) =>
        `${paint.sky(plugin)} only runs on the ${paint.bold(declared)} ${axis}, but this bot uses the ${paint.bold(host)} ${axis}. Remove the ${paint.bold('attach')} call, or move the bot to the ${paint.bold(declared)} ${axis}.`,
    [SeedcordErrorCode.CorePluginKeyHoldsGroup]: (key: string) =>
        `${paint.sky(key)} already holds a group of plugins. Attach this one under a name of its own.`,
    [SeedcordErrorCode.CorePluginReservedChannel]: (key: string) =>
        `${paint.sky(key)} is a channel the framework logs on. Attach the plugin under another key.`,
    [SeedcordErrorCode.CoreApplicationUnavailable]: () =>
        "The bot's application id resolves during startup. You read it before that. Read it inside a handler, inside a plugin's ready(), or after start() resolves. An edge bot resolves it on its first request.",
    [SeedcordErrorCode.CoreEdgeUnbuilt]: () =>
        `This worker doesn't have a public key and command ids. ${paint.bold('seedcord build')} reads them from Discord and writes them into the worker it builds. Deploy that build.`,
    [SeedcordErrorCode.CoreFetchBeforeStart]: () =>
        `${paint.bold('fetch()')} ran before ${paint.bold('start()')}. Call ${paint.bold('await seedcord.start()')} before your server passes requests to ${paint.bold('fetch()')}.`,
    [SeedcordErrorCode.CoreAccessorUnresolved]: (accessor: string, key: string) =>
        `${paint.sky(`${accessor}.${key}`)} doesn't have a value yet. ${accessor} fills during startup, but a read at the top of a file runs before that. Read it inside a handler, or after start() resolves.`,
    [SeedcordErrorCode.CoreLifecycleUnavailable]: () =>
        `core.shutdown.addTask() does not work on an edge bot. Cloudflare doesn't run a shutdown hook when it stops an isolate, so a shutdown task would never run. To use shutdown tasks, run the bot on node with new Seedcord(config).start().`,
    [SeedcordErrorCode.CoreCommandGuildsEmpty]: (commandName: string) =>
        `${paint.sky(commandName)} registers to the 'config' guilds, but commands.guilds is empty.\nList the ids under commands.guilds, or pass them to @RegisterCommand('guild', [...]).`,
    [SeedcordErrorCode.CoreCommandGuildDeployFailed]: (guildId: string, reason: string, status?: number) =>
        `Discord refused the command deploy for guild ${paint.sky(guildId)}. ${reasonThen(reason, deployFix(status, 'Check that the id is right, and that your bot is in that server.'))}`,
    [SeedcordErrorCode.CoreCommandGlobalDeployFailed]: (reason: string, status?: number) =>
        `Discord refused the global command deploy. ${reasonThen(reason, deployFix(status, 'Try again. If it keeps failing, check discordstatus.com.'))}`,
    [SeedcordErrorCode.CoreWebhookUrlInvalid]: (className: string) =>
        `${paint.sky(className)} was given a URL that is not a Discord webhook URL. Pass the webhook URL from the channel's Integrations settings. It looks like ${paint.bold('https://discord.com/api/webhooks/<id>/<token>')}.`,
    [SeedcordErrorCode.CoreDiscordReadFailed]: (what: string, reason: string, fix?: string) =>
        `Could not read ${what} from Discord (${reason}). ${fix ?? `Check that ${token()} is still valid.`}`,
    [SeedcordErrorCode.CoreDuplicateName]: (
        kind: string,
        name: string,
        sources: readonly string[] = [],
        note?: string
    ) =>
        `${sources.length > 0 ? `${allOf.format(sources)} define the ${kind} ${quoted(name)}.` : `The ${kind} ${quoted(name)} is defined twice.`}${note ? ` ${note}` : ''} Rename one.`,

    [SeedcordErrorCode.DecoratorCommandAlreadyRegistered]: (
        commandName: string,
        existingCall: string,
        requestedCall: string
    ) =>
        `${paint.sky(commandName)} is registered twice, first with ${existingCall}, then with ${requestedCall}. Keep one.`,
    [SeedcordErrorCode.DecoratorCommandGlobalWithGuilds]: (className: string) =>
        `${paint.sky(className)} passes guild ids to ${paint.bold("@RegisterCommand('global')")}. Remove them, or register it with ${paint.bold("@RegisterCommand('guild', [...])")}.`,
    [SeedcordErrorCode.DecoratorCommandGuildWithoutGuilds]: (className: string) =>
        `${paint.sky(className)} uses ${paint.bold("@RegisterCommand('guild')")} with an empty guild list. Pass the guild ids as the second argument.`,
    [SeedcordErrorCode.DecoratorInvalidMiddlewarePriority]: (className: string, priority: string) =>
        `${paint.sky(className)} sets its middleware priority to ${priority}. Pass a finite number.`,
    [SeedcordErrorCode.DecoratorWebhookUrlMissing]: (className: string) =>
        `${paint.sky(className)} extends WebhookLog without a ${paint.bold('@WebhookUrl')} decorator. Pass it the name of the env var that holds the webhook URL, or a function that returns the URL.`,
    [SeedcordErrorCode.DecoratorEmptyMiddlewareFilter]: (className: string, key: string) =>
        `${paint.sky(className)} passes an empty array as ${paint.bold(key)}. Remove the key to run the middleware on everything.`,
    [SeedcordErrorCode.DecoratorDuplicateKey]: (decorator: string, className: string, key: string, fix: string) =>
        `${paint.bold(decorator)} on ${paint.sky(className)} lists ${quoted(key)} twice. ${fix}`,

    [SeedcordErrorCode.ReplyIllegalAckState]: (method: string, reason: string, alternative: string, routeId: string) =>
        `${paint.sky(`${method}()`)} was called when ${reason}.\n${alternative} (route ${paint.mute(routeId)})`,
    [SeedcordErrorCode.ReplyComponentSerialization]: (
        componentClass: string,
        index: number,
        detail: string,
        routeId: string
    ) =>
        `${paint.sky(componentClass)} at components[${index}] failed to serialize: ${detail.replace(/\.$/, '')}. (route ${paint.mute(routeId)})`,
    [SeedcordErrorCode.ReplyForeignEditTarget]: (method: string, targetId: string, routeId: string) =>
        `${paint.sky(`${method}()`)} was passed message ${targetId}, which this interaction did not send.\nPass a message that reply(), followUp(), edit(), or update() returned for this interaction. (route ${paint.mute(routeId)})`,
    [SeedcordErrorCode.ReplyUpdateWithoutSource]: (method: string, routeId: string) =>
        `${paint.sky(`${method}()`)} was called on a modal that a command opened. That modal doesn't have a source message.\nUse reply() or defer(). (route ${paint.mute(routeId)})`,
    [SeedcordErrorCode.ReplyCallbackMissingMessage]: (method: string, routeId: string) =>
        `Discord's interaction callback for ${paint.sky(`${method}()`)} didn't return a message. (route ${paint.mute(routeId)})`,

    [SeedcordErrorCode.CustomIdInvalidPrefix]: (prefix: string) =>
        `The customId prefix ${quoted(prefix)} is empty or holds a colon or a control character. Pick a prefix without them.`,
    [SeedcordErrorCode.CustomIdReservedFieldName]: (field: string) =>
        `The customId field name ${quoted(field)} looks like an integer. JS reorders integer keys, which would scramble the field order. Give it a name that is not a number.`,
    [SeedcordErrorCode.CustomIdEmptyChoices]: (field: string, method: string) =>
        `The customId field ${quoted(field)} uses ${method}() without choices. Give it at least one choice, or make the field nullable.`,
    [SeedcordErrorCode.CustomIdInvalidBounds]: (field: string, min: number, max: number) =>
        `The customId field ${quoted(field)} has min ${min}, which is greater than max ${max}. Swap them, or fix the one that is wrong.`,
    [SeedcordErrorCode.CustomIdValueRejected]: (field: string, expected: string, value: string) =>
        `The customId field ${quoted(field)} expects ${expected}, but encode() got ${value}.`,
    [SeedcordErrorCode.CustomIdWireTooLong]: (prefix: string, length: number) =>
        `A customId encoded by ${quoted(prefix)} is ${length} characters, but Discord allows at most 100. Shorten the prefix, or move a field out of the customId.`,
    [SeedcordErrorCode.CustomIdHandlerRouteMissing]: (className: string) =>
        `${paint.sky(className)} is missing its route decorator. Add the one that matches its base, for example ${paint.bold('@ButtonRoute')} or ${paint.bold('@UserMenuRoute')}.`,
    [SeedcordErrorCode.MatchCaseMissing]: (handler: string, kind: string, value: string) =>
        `${paint.bold(handler)}'s match() doesn't have a case for the ${kind} ${quoted(value)}. Add one to the object you pass to match().`,
    [SeedcordErrorCode.AutocompleteNoFocusedOption]: () =>
        'Discord sent an autocomplete payload without a focused option.',
    [SeedcordErrorCode.ModalFieldNotFound]: (customId: string) =>
        `The submitted modal doesn't have a field with the custom id ${quoted(customId)}. Check it against the id you gave the component when you built the modal.`,
    [SeedcordErrorCode.ModalFieldWrongKind]: (customId: string, kind: string, getter?: string) =>
        getter
            ? `The modal field ${quoted(customId)} holds ${kind}. Read it with ${paint.bold(`${getter}()`)}.`
            : `The modal field ${quoted(customId)} holds ${kind}, but none of the getters read that kind.`,
    [SeedcordErrorCode.ModalFieldEmpty]: (customId: string) =>
        `The modal field ${quoted(customId)} doesn't have a value picked. Build the component as required, or read it without the required argument.`,
    [SeedcordErrorCode.ModalFieldChannelType]: (customId: string, picked: string, allowed: readonly string[]) =>
        `The modal field ${quoted(customId)} picked a ${picked} channel, but this read allows ${oneOf.format(allowed)}. Give the channel select the same channel types.`,
    [SeedcordErrorCode.CustomIdWireStale]: (prefix: string) =>
        `The customId ${quoted(prefix)} was encoded under an older shape of this definition because adding, removing, changing, or moving a field changes its layout hash.`,
    [SeedcordErrorCode.CustomIdWireInvalid]: (detail: string) =>
        `The customId could not be decoded. ${sentence(detail)}`,
    [SeedcordErrorCode.DispatchStateMissing]: (key: string) =>
        `Nothing set ${paint.sky(key)} on this dispatch. Check that the middleware writing it is registered and that its filter covers this dispatch.`,

    [SeedcordErrorCode.InvalidDuration]: (
        where: string,
        input: string | number,
        { unit, range }: { unit: string; range: string } = { unit: 'seconds', range: 'above 0' }
    ) =>
        typeof input === 'number'
            ? `${where} got ${paint.iris(input)} ${unit}. Pass a finite number ${range}, or a duration string like ${paint.sky("'30m'")}.`
            : `${where} got ${quoted(input)}, which isn't a duration. Write a whole number above 0 and a unit (ms, s, m, h or d), like ${paint.sky("'90s'")} or ${paint.sky("'2h'")}.`,
    [SeedcordErrorCode.PaginationInvalidPerPage]: (perPage: number) =>
        `perPage is ${perPage}. Pass a positive integer.`,
    [SeedcordErrorCode.PaginationControlCount]: (count: number, max: number) =>
        `This control row has ${counted(count, 'button', 'buttons')}. Use between 1 and ${max} buttons, the most Discord allows in one row.`,
    [SeedcordErrorCode.PaginationDuplicateControls]: (key: string) =>
        `This control row repeats the ${paint.sky(key)} control. Each control can appear once in a row.`,

    [SeedcordErrorCode.ColorUnresolvable]: (value: string) =>
        `Cannot convert ${value} into a color. Pass a hex string like '#5865f2', a number, an [r, g, b] tuple, or a color name from the palette.`,
    [SeedcordErrorCode.ColorOutOfRange]: (value: number) =>
        `${value} is outside Discord's color range, 0 to 16777215 (0xffffff).`,

    [SeedcordErrorCode.UtilTableOptionInvalid]: (option: string, expected: string, value: number) =>
        `renderTable's ${paint.bold(option)} is ${value}. Pass ${expected}.`,
    [SeedcordErrorCode.UtilUnhandledUnionMember]: (value: string) =>
        `assertNever() ran with ${value}, which its types ruled out. Something passed a value outside the union.`,
    [SeedcordErrorCode.LoggerFileNameHasFolder]: (filename: string, logsFolder: string) =>
        `${paint.bold('WinstonFileSink')} got ${paint.path(filename)} as its ${paint.bold('filename')}, which has a folder in it. File logs always go in ${paint.path(logsFolder)}. Pass only the file name, like ${paint.sky("'bot-{date}.log'")}.`,
    [SeedcordErrorCode.PluginOptionsRejected]: (pluginName: string, reason: string) =>
        `${paint.sky(pluginName)} rejected its options. ${sentence(capitalized(reason))}`,
    [SeedcordErrorCode.PluginDisposeFailures]: (count: number) =>
        `${paint.iris(count)} plugins failed to dispose. Each one is listed below.`,
    [SeedcordErrorCode.PluginServiceDecoratorMissing]: (decorator: string, className: string) =>
        `${paint.sky(className)} is missing ${paint.bold(decorator)}. Add it to the class to register the service.`,
    [SeedcordErrorCode.PluginNotReady]: (pluginName: string, member: string) =>
        `${paint.sky(`${pluginName}.${member}`)} was read before the plugin finished ${paint.bold('init()')} or after ${paint.bold('dispose()')}. Read it inside a handler, which runs after start() resolves and before the bot shuts down.`,
    [SeedcordErrorCode.PluginConnectionFailed]: (service: string, reason: string, option: string, target?: string) =>
        `Could not connect to ${paint.bold(service)}${target ? ` (${paint.sky(target)})` : ''}: ${reason}. Check that the database is running and that ${paint.bold(option)} points at it.`,
    [SeedcordErrorCode.PluginDisconnectFailed]: (service: string) =>
        `Could not close the ${paint.bold(service)} connection cleanly during shutdown.`,

    [SeedcordErrorCode.PluginMongooseModelCreationFailed]: (modelName: string, className: string) =>
        `Could not build the mongoose model ${paint.sky(modelName)} for ${paint.bold(className)}. Check that another model doesn't already use that name and that the class has a schema.`,
    [SeedcordErrorCode.PluginMongooseModelNameMissing]: (className: string) =>
        `${paint.sky(className)} passes an empty model name to ${paint.bold('@RegisterMongooseService()')}. Pass a non-empty modelName.`,

    [SeedcordErrorCode.PluginKyselyServiceTableMissing]: (className: string) =>
        `${paint.sky(className)} doesn't have a table. Pass one to ${paint.bold('@RegisterKyselyService()')}.`,
    [SeedcordErrorCode.PluginKyselyInvalidStepCount]: (steps: number) =>
        `The migration step count is ${steps}. Pass zero or a positive integer.`,
    [SeedcordErrorCode.PluginKyselyUnknownDirection]: (direction: unknown) =>
        `${paint.sky(String(direction))} is not a migration direction. Pass 'up' or 'down'.`,
    [SeedcordErrorCode.PluginKyselyInvalidMigrationModule]: (filePath: string) =>
        `${paint.path(filePath)} needs an up function because it is in the migrations folder. Export up, and down if you need it, by name or on a default export object. If the file is a helper, move it out of the folder.`,
    [SeedcordErrorCode.PluginKyselyNonErrorFailure]: (message: string) =>
        `A migration failed with a value that is not an Error: ${message}.`,

    [SeedcordErrorCode.PluginTasksNotLoaded]: (key: string, path: string) =>
        `${paint.sky(key)} is not a loaded task. Export it from a file under ${paint.path(path)} with ${paint.bold('@RegisterTask')}.`,
    [SeedcordErrorCode.PluginTasksInvalidPattern]: (key: string, file: string, pattern: string, reason: string) =>
        `The task ${paint.sky(key)} in ${paint.path(file)} has the cron pattern ${paint.sky(pattern)}, which croner can't parse. ${reasonThen(capitalized(reason), 'Fix that part of the pattern.')}`,
    [SeedcordErrorCode.PluginTasksInvalidOption]: (option: string, value: string, fix: string) =>
        `${option} is ${quoted(value)}. ${fix}`,
    [SeedcordErrorCode.PluginTasksPatternMissing]: (key: string) =>
        `${paint.sky(key)} doesn't have a cron pattern. Pass one to ${paint.bold('@RegisterTask')} to pause, resume, or read its next run.`,
    [SeedcordErrorCode.PluginTasksAtTooEarly]: (key: string, at: number) =>
        `${paint.bold('schedule()')} got ${paint.iris(at)} as ${paint.bold('at')} for ${paint.sky(key)}, which is before the year 2000. A number that small is usually a timestamp in seconds, or a missing value read as ${paint.iris(0)}. Pass milliseconds, like ${paint.sky('Date.now() + 60_000')}.`,
    [SeedcordErrorCode.PluginTasksDurationTooLong]: (key: string, duration: string) =>
        `${paint.bold('schedule()')} got ${quoted(duration)} for ${paint.sky(key)}, which ends after the last date a JavaScript ${paint.bold('Date')} can hold, in the year 275760. Pass a shorter duration as ${paint.bold('in')}.`,
    [SeedcordErrorCode.PluginTasksKeyTaken]: (key: string, loadedFrom: string) =>
        `${paint.sky(key)} is the key of a different class, loaded from ${paint.path(loadedFrom)}. Pass that class, or give one of them its own ${paint.bold('key')}.`,
    [SeedcordErrorCode.PluginI18nSyntax]: (place: string, detail: string) =>
        `Fluent can't parse ${paint.path(place)}: ${detail}. Fix the syntax on that line.`,
    [SeedcordErrorCode.PluginI18nNotALocale]: (file: string, like: readonly string[]) => {
        const extension = file.slice(file.lastIndexOf('.'));
        return `${paint.path(file)} isn't named after a Discord locale code. Rename it to ${like.length > 0 ? oneOf.format(like.map((locale) => paint.path(`${locale}${extension}`))) : `a code from Discord's locale list, like ${paint.path(`en-US${extension}`)}`}.`;
    },
    [SeedcordErrorCode.PluginI18nNotInBase]: (place: string, what: string, baseFile: string) =>
        `${paint.path(place)} has ${what}, but ${paint.path(baseFile)} doesn't. ${paint.bold('t()')} only accepts the keys and variables in the base file. Add it to ${paint.path(baseFile)} first, or remove it here.`,
    [SeedcordErrorCode.PluginI18nOutOfDate]: (key: string) =>
        `${paint.bold(`t('${key}')`)} isn't in any locale file. Run ${paint.bold('seedcord codegen')} to update what ${paint.bold('t()')} accepts, then fix the calls that TypeScript reports.`,
    [SeedcordErrorCode.PluginI18nCommandProblems]: (count: number) =>
        `${paint.iris(count)} problems in the command translation files need fixing. Each one is listed below.`,
    [SeedcordErrorCode.PluginI18nFormatFailed]: (key: string, file: string, reason: string) =>
        `${paint.bold(`t('${key}')`)} couldn't format the text in ${paint.path(file)}: ${reason}. Pass every variable that the message and the messages it uses need.`,
    [SeedcordErrorCode.PluginI18nUnknownCommand]: (file: string, path: string) =>
        `${paint.path(file)} translates ${paint.sky(path)}, but none of your commands has it. Fix the name. Running ${paint.bold('seedcord codegen')} and a type-check finds these before a deploy.`,
    [SeedcordErrorCode.PluginI18nNotTranslations]: (file: string) =>
        `${paint.path(file)} doesn't export command translations. Make its default export ${paint.bold('commandTranslations({ ... })')}.`,
    [SeedcordErrorCode.PluginI18nDiscordRejects]: (file: string, path: string, value: string, accepts: string) =>
        `${paint.path(file)} sets ${paint.sky(path)} to ${quoted(value)}, but Discord only accepts ${accepts}. Change the translation to fit.`,
    [SeedcordErrorCode.PluginI18nMissingReference]: (place: string, reference: string) =>
        `${paint.path(place)} uses ${paint.sky(reference)}, but that file doesn't define it. Define ${paint.sky(reference)} in this file too. Fluent formats each file on its own.`,
    [SeedcordErrorCode.PluginI18nBaseMissing]: (dir: string, baseFile: string) =>
        `${paint.path(dir)} doesn't have ${paint.path(baseFile)}, the file that lists every message. Add it, or set ${paint.bold('base')} to a locale that has a file.`,

    [SeedcordErrorCode.PluginOAuthLoginNeeded]: (userId: string, why: LoginNeededReason) =>
        `The user ${paint.sky(userId)} has to log in with Discord. ${loginNeededBecause(why)} Send them to the login link.`,
    [SeedcordErrorCode.PluginOAuthIdentifyMissing]: () =>
        `Discord didn't return the user who logged in because the authorize link didn't request the ${paint.bold('identify')} scope. Build the link with ${paint.bold('authorizeUrl()')}, which always adds it.`,
    [SeedcordErrorCode.PluginOAuthTokensInMemory]: (plugin: string) =>
        `${paint.sky(plugin)} saves each user's tokens in ${paint.bold('kv')}, and this bot's ${paint.bold('kv')} keeps everything in memory. A restart would delete the tokens. Set ${paint.bold('kv')} in your bot's config to a driver that saves to a file or a database.`,
    [SeedcordErrorCode.PluginOAuthSecretRefused]: () =>
        `Discord refused the client secret. Copy it again from your application's OAuth2 page in the Developer Portal. The OAuth plugin reads it from ${paint.bold('DISCORD_CLIENT_SECRET')}, and ${paint.sky('OAuthClient')} takes it as ${paint.bold('clientSecret')}.`,

    [SeedcordErrorCode.PluginLinkedRolesValueRejected]: (key: string, returned: string, fix: string) =>
        `${paint.bold('values')} returned ${returned} for ${paint.sky(key)}. ${fix}`,
    [SeedcordErrorCode.PluginLinkedRolesTokensNotKept]: (method: 'push' | 'clear') =>
        `${paint.bold(`${method}()`)} needs each user's saved tokens, and this bot doesn't save them. Set ${paint.bold('keepTokens: true')} in ${paint.bold('LinkedRoles.with()')}. Users who connected before that have to connect again.`,
    [SeedcordErrorCode.CliCancelled]: () => 'Cancelled.',

    [SeedcordErrorCode.CliConfigInvalidExport]: () =>
        `The seedcord config file must export an object as its default, like ${paint.bold('export default defineConfig({ ... })')}.`,
    [SeedcordErrorCode.CliConfigNotFound]: (baseDir: string, candidates: readonly string[]) =>
        `Searched ${paint.path(baseDir)} for ${oneOf.format(candidates)} and didn't find one. Run the command from your bot's folder, or create a ${paint.sky('seedcord.config.ts')} there.`,
    [SeedcordErrorCode.CliConfigInvalidField]: (field: string, expected: string) =>
        `${paint.bold(field)} in the seedcord config must be ${expected}.`,
    [SeedcordErrorCode.CliFileNotFound]: (path: string, field: string) =>
        `Cannot find ${paint.path(path)}. Point ${paint.bold(field)} in the seedcord config at a file that exists.`,
    [SeedcordErrorCode.CliInstanceInvalid]: (instancePath: string) =>
        `${paint.path(instancePath)} must export the bot as its default: a ${paint.bold('new Seedcord(...)')} from ${paint.bold('@seedcord/gateway')} or ${paint.bold('@seedcord/http')}.`,
    [SeedcordErrorCode.CliStartFailed]: (instancePath: string, reason: string) =>
        `Failed to start the bot from ${paint.path(instancePath)}: ${reason}`,
    [SeedcordErrorCode.CliTsconfigNotFound]: (configDir: string, configured?: string) =>
        configured
            ? `${paint.bold('build.tsconfig')} points at ${paint.path(configured)}, which does not exist. Fix the path, or remove it to use the ${paint.sky('tsconfig.json')} in ${paint.path(configDir)}.`
            : `${paint.path(configDir)} does not contain a ${paint.sky('tsconfig.json')}. Add one there, or set ${paint.bold('build.tsconfig')} in the seedcord config.`,
    [SeedcordErrorCode.CliDependencyMissing]: (packages: readonly string[], projectDir: string, why: string) =>
        `Add ${allOf.format(packages.map((name) => paint.bold(name)))} to ${paint.path(projectDir)} as ${isOne(packages.length) ? 'a dev dependency' : 'dev dependencies'}. ${why}`,
    [SeedcordErrorCode.CliBuildFailed]: (diagnostics: string) => `Type check failed:\n${diagnostics}`,
    [SeedcordErrorCode.CliBundleFailed]: (reason: string) => `Vite could not bundle the bot:\n${reason}`,
    [SeedcordErrorCode.CliConfigOutDirDeletesRoot]: (outDir: string, root: string) =>
        `${paint.bold('build.outDir')} is ${paint.path(outDir)}, which contains ${paint.bold('root')} (${paint.path(root)}). ${paint.bold('seedcord build')} empties ${paint.bold('outDir')} before it writes. Point it at a folder of its own, like ${paint.sky('./dist')}.`,
    [SeedcordErrorCode.CliBuildOutDirNotEmpty]: (outDir: string) =>
        `${paint.bold('build.outDir')} is ${paint.path(outDir)}, which already contains other files. ${paint.bold('seedcord build')} empties ${paint.bold('outDir')} before it writes. Point it at an empty folder, or delete what is in it.`,
    [SeedcordErrorCode.CliProblems]: (count: number) =>
        `${paint.iris(count)} problems need fixing. Each one is listed below.`,
    [SeedcordErrorCode.CliEdgeCommandsNotDeployed]: (lines: readonly string[]) =>
        `${paint.iris(lines.length)} ${isOne(lines.length) ? 'command is' : 'commands are'} in your code without a deployed id on Discord, so the build cannot link ${isOne(lines.length) ? 'it' : 'them'}. Deploy with ${paint.bold('seedcord commands deploy')}, then build again.\n${lines.join('\n')}`,
    [SeedcordErrorCode.CliDevRuntimeNotRunning]: (method: string) =>
        `${paint.bold('seedcord dev')} called ${paint.bold(method)} while the dev runtime was not running. This is a bug in seedcord.`,
    [SeedcordErrorCode.CliDeployNoCommandsFolder]: (instance: string) =>
        `${paint.path(instance)} doesn't have a command to deploy because it doesn't set ${paint.bold('bot.commands.path')} and none of its plugins contribute one. Point ${paint.bold('bot.commands.path')} at your commands folder.`,
    [SeedcordErrorCode.CliNeedsYes]: (command: string, action: string) =>
        `${paint.bold(command)} asks before it ${action}, but it can only ask in a terminal with ${paint.bold('CI')} unset. Pass ${paint.bold('--yes')} to skip the question.`,
    [SeedcordErrorCode.CliNoScopeGiven]: (flags: readonly string[], note?: string) =>
        `No scope given. Pass ${oneOf.format(flags.map((flag) => paint.bold(flag)))}.${note ? ` ${note}` : ''}`,
    [SeedcordErrorCode.CliCommandConstructorThrew]: (name: string, file: string, reason: string) =>
        `${paint.sky(name)} threw while seedcord constructed it. Fix its constructor in ${paint.path(file)}. ${reason}`,
    [SeedcordErrorCode.CliCommandNotACommand]: (name: string, file: string) =>
        `${paint.bold(name)} in ${paint.path(file)} carries ${paint.bold('@RegisterCommand')}, but its component is not a slash command or a context menu. Extend ${paint.bold("BuilderComponent<'command'>")} or ${paint.bold("BuilderComponent<'context_menu'>")}.`,
    [SeedcordErrorCode.CliSomeFailed]: (things: string, action: string) =>
        `Some ${things} could not be ${action}. The warnings above give the reason for each one.`,
    [SeedcordErrorCode.CliEdgeOnBun]: () =>
        `seedcord loads ${paint.path('cloudflare.config.ts')} through Cloudflare's config loader, which throws on Bun. Run the CLI on Node without ${paint.bold('--bun')}, as in ${paint.bold('bun run dev')}.`,
    [SeedcordErrorCode.CliEdgeNoWorker]: (cloudflareConfig: string) =>
        `${paint.path(cloudflareConfig)} doesn't set ${paint.bold('worker')}. Set ${paint.bold('worker')} to your worker's ${paint.bold('name')} and ${paint.bold('compatibilityDate')}.`,
    [SeedcordErrorCode.CliYarnPnp]: () =>
        `seedcord reads its packages from ${paint.path('node_modules')}, and Yarn's Plug'n'Play doesn't create that folder. Add ${paint.bold('nodeLinker: node-modules')} to ${paint.path('.yarnrc.yml')}, then run ${paint.bold('yarn install')}.`,
    [SeedcordErrorCode.CliNotProjectInstall]: (cliDir: string, projectInstall: string) =>
        `This ${paint.bold('seedcord')} runs from ${paint.path(cliDir)}, but the project installs its own at ${paint.path(projectInstall)}. The CLI and the bot must load the same seedcord packages. Run the command through a script in the project's ${paint.path('package.json')}.`,
    [SeedcordErrorCode.CliViteEnvironmentMissing]: (name: string, created: readonly string[]) =>
        `seedcord needs Vite's ${paint.bold(name)} environment, but Vite created only ${allOf.format(created.map((environment) => paint.bold(environment)))}. Look in ${paint.bold('vitePlugins')} for a plugin whose ${paint.bold('config')} hook rewrites ${paint.bold('environments')}.`,
    [SeedcordErrorCode.CliListedFolderUnusable]: (folder: string, problem: keyof typeof listedFolderProblems) =>
        `${paint.bold('files')} in seedcord.config.ts lists ${paint.path(folder)}, ${listedFolderProblems[problem]}`,
    [SeedcordErrorCode.CliDevAlreadyRunning]: (configDir: string, pid: number, startedAt: string, lockFile: string) =>
        `Another ${paint.bold('seedcord dev')} is running this bot's application from ${paint.path(configDir)} (pid ${pid}, started ${startedAt}). Two dev sessions on one application overwrite each other's commands and endpoint URLs. Press ${paint.bold('q')} in that session, or delete ${paint.path(lockFile)} if that session is no longer running.`,
    [SeedcordErrorCode.CliDevLockFolderNotOwned]: (folder: string) =>
        `Another user owns ${paint.path(folder)}, the folder ${paint.bold('seedcord dev')} writes its session locks to. That account could write a lock there that blocks your dev sessions. Ask that user or an admin to delete the folder, then start ${paint.bold('seedcord dev')} again.`,
    [SeedcordErrorCode.CliPluginCodegenThrew]: (plugin: string, key: string, reason: string) =>
        `The ${paint.bold('codegen()')} of the plugin attached at ${paint.sky(key)} (${paint.sky(plugin)}) threw. ${sentence(reason)} ${paint.bold('seedcord codegen')} calls ${paint.bold('codegen()')} without running ${paint.bold('init()')} first, so read only constructor state and files in ${paint.bold('codegen()')}.`,
    [SeedcordErrorCode.CliPluginCodegenNoId]: (plugin: string, key: string) =>
        `The plugin attached at ${paint.sky(key)} (${paint.sky(plugin)}) needs an id because it has a ${paint.bold('codegen()')}. Add ${paint.bold("static readonly id = '<your package name>'")} to the class.`,
    [SeedcordErrorCode.CliPluginCodegenValue]: (id: string, key: string, path: string, value: string) =>
        `The ${paint.bold('codegen()')} of the plugin attached at ${paint.sky(key)} (${paint.sky(id)}) returned ${value} at ${paint.bold(path)}. Codegen can't write that value as a type. It writes plain data, and classes or objects that a project file or the plugin's package exports. Export the value from a file, or return plain data.`,
    [SeedcordErrorCode.CliPluginCodegenConflict]: (id: string, first: string, second: string, path: string) =>
        `The plugins attached at ${paint.sky(first)} and ${paint.sky(second)} are both ${paint.bold(id)}, but their ${paint.bold('codegen()')} results differ at ${paint.bold(path)}. Every attachment of one plugin shares one type, so both have to return the same value there. Change that value in the files one of them reads, or attach the plugin once.`,
    [SeedcordErrorCode.CliAskBadQuestion]: (minLength: number) =>
        `${paint.bold('seedcord ask')} takes a question of at least ${minLength} characters, with a letter or a number in them. Run something like ${paint.bold('seedcord ask "how do i refuse a command"')}.`,
    [SeedcordErrorCode.CliAskHasToWait]: (wait: string, guide: string) =>
        `${wait} You can read the guide at ${paint.sky(guide)} in the meantime.`,
    [SeedcordErrorCode.CliAskFailed]: (reason: string, guide: string) =>
        `The guide search failed. ${reason}. Try again, or read the guide at ${paint.sky(guide)}.`,
    [SeedcordErrorCode.CliHostContractMismatch]: (transport: string) =>
        `This version of ${paint.bold('seedcord')} can't load a bot built with your version of ${paint.bold(transport)}. Update ${paint.bold('seedcord')} and ${paint.bold(transport)} together to their latest versions.`,
    [SeedcordErrorCode.CliEmojiNameUnknown]: (name: string, where: string, fix: string) =>
        `${where} doesn't have an emoji with the name ${paint.bold(name)}. ${fix}`,
    [SeedcordErrorCode.CliEmojiDownloadFailed]: (status: number) => `Discord's CDN answered ${status}`,
    [SeedcordErrorCode.CliEmojiRollbackFailed]: (reason: string, parked: string) =>
        `${reason}, and the old emoji is still on Discord as ${paint.bold(parked)}. Delete it with ${paint.bold(`seedcord emojis remove ${parked}`)}, then push again`,
    [SeedcordErrorCode.CliBuildClientFolderTaken]: (folder: string, outDir: string) =>
        `${paint.path(folder)} builds into ${paint.path(outDir)}. Your built bot would lose those modules because building your pages empties that folder. Rename the folder.`,
    [SeedcordErrorCode.CliAssetsPathTaken]: (folder: string, assetsPath: string) =>
        `${paint.path(folder)} would be served under ${paint.sky(assetsPath)}, where Vite writes your pages' hashed files and browsers keep everything for a year. Visitors would keep an old copy of any file you replace there. Rename it, for example to ${paint.sky('images')}.`,
    [SeedcordErrorCode.CliViteBaseUnsupported]: (base: string) =>
        `A Vite plugin in ${paint.bold('vitePlugins')} set ${paint.bold('base')} to ${paint.sky(base)}, but seedcord serves your pages from the bot's root. The pages' links would then point at files the bot doesn't serve. Remove the ${paint.bold('base')} option from that plugin.`,
    [SeedcordErrorCode.CliClientDirUnusable]: (folder: string, problem: keyof typeof clientDirProblems) =>
        `${paint.bold('client.dir')} in seedcord.config.ts points at ${paint.path(folder)}, ${clientDirProblems[problem]} Point ${paint.bold('client.dir')} at a folder of its own, like ${paint.sky('./client')}.`,
    [SeedcordErrorCode.CliDevQuitRequired]: () =>
        `You changed code that a ${paint.bold('preload')} entry loads, and a restart doesn't import ${paint.bold('preload')} again. Run ${paint.bold('seedcord dev')} again to load the change.`,
    [SeedcordErrorCode.CliPickerNeedsTerminal]: (opener: string, skipWith: string, example: string) =>
        `${paint.bold(opener)} without ${skipWith} opens a picker, but a picker only opens in a terminal with ${paint.bold('CI')} unset. Pass ${skipWith}, as in ${paint.bold(example)}.`,
    [SeedcordErrorCode.CliCodegenOutOfDate]: (outputPath: string) =>
        `${paint.path(outputPath)} is out of date. Run ${paint.bold('seedcord codegen')} and commit it.`,
    [SeedcordErrorCode.CliEdgeWithoutWorkerdCondition]: (cloudflareConfig: string, tsconfig: string) =>
        `${paint.path(cloudflareConfig)} makes this an edge bot, but ${paint.path(tsconfig)} leaves out ${paint.bold('"customConditions": ["workerd"]')}. Add it to compilerOptions for an edge bot, or set ${paint.bold('build.tsconfig')} to the tsconfig that holds it. For a node bot, move ${paint.path(cloudflareConfig)} out of this folder.`,
    [SeedcordErrorCode.CliWorkerdConditionWithoutCloudflareConfig]: (tsconfig: string, configDir: string) =>
        `${paint.path(tsconfig)} sets the ${paint.bold('workerd')} condition, which only an edge bot uses, but ${paint.path(configDir)} has no ${paint.path('cloudflare.config.ts')}. Add one for an edge bot. For a node bot, remove ${paint.bold('"workerd"')} from customConditions.`,
    [SeedcordErrorCode.CliConfigFileUnreadable]: (tool: string, file: string, output: string) =>
        `${tool} could not read ${paint.path(file)}. Fix the problem it reports:\n${output}`,
    [SeedcordErrorCode.CliConfigFieldUnused]: (field: string, file: string, why: string) =>
        `${paint.path(file)} sets ${paint.bold(field)}. ${why} Remove ${paint.bold(field)} from ${paint.path(file)}.`,
    [SeedcordErrorCode.CliEdgeCompatDateTooOld]: (cloudflareConfig: string, date: string, firstDate: string) =>
        `A seedcord edge bot needs Cloudflare's Node compat. ${paint.path(cloudflareConfig)} sets ${paint.bold('compatibilityDate')} to ${date}, but Cloudflare turns Node compat on by default only from ${firstDate}. Set the date to ${firstDate} or later, or add ${paint.bold("'nodejs_compat'")} to ${paint.bold('compatibilityFlags')}.`,
    [SeedcordErrorCode.CliEdgeNodeCompatOff]: (cloudflareConfig: string) =>
        `A seedcord edge bot needs Cloudflare's Node compat, but ${paint.path(cloudflareConfig)} turns it off with ${paint.bold("'no_nodejs_compat'")}. Remove that flag from ${paint.bold('compatibilityFlags')}.`,
    [SeedcordErrorCode.CliEdgeBootFailed]: (reason: string) =>
        `The build could not start the worker in workerd, the runtime Cloudflare runs it on.\n${reason}`,
    [SeedcordErrorCode.CliEdgeRootHoldsConfig]: (configFile: string, root: string) =>
        `An edge build bundles every file under ${paint.bold('root')}. ${paint.path(configFile)} sets ${paint.bold('root')} to ${paint.path(root)}, so the bundle would pull in that config file and tool configs like ${paint.sky('eslint.config.ts')}. Those break the bundle. Set ${paint.bold('root')} to the folder that holds the bot's code, like ${paint.sky("'./src'")}.`,
    [SeedcordErrorCode.CliTypescriptNotStarted]: (tsc: string, reason: string) =>
        `Could not start TypeScript at ${paint.path(tsc)}: ${reason}`,
    [SeedcordErrorCode.CliPathHasHash]: (path: string) =>
        `${paint.path(path)} has a ${paint.bold('#')} in its path. Vite cuts a path at its first ${paint.bold('#')}. Rename that folder or file, or move the project to a folder without one.`,
    [SeedcordErrorCode.CliTunnelUrlUnavailable]: (seconds: number) =>
        `cloudflared did not report a tunnel URL within ${seconds}s. Check that the binary runs and that the network allows it.`,
    [SeedcordErrorCode.CliTunnelNotVerified]: (url: string) =>
        `Discord rejected ${paint.sky(url)} as an endpoint URL. Discord tests the URL with a request it signs with your application's key, so check that ${paint.bold('DISCORD_PUBLIC_KEY')} matches your application.`,
    [SeedcordErrorCode.CliTunnelUnreachable]: (url: string, seconds: number) =>
        `${paint.sky(url)} did not answer within ${seconds}s, so nothing was PATCHed to Discord.`,

    [SeedcordErrorCode.CreateFlagNotApplicable]: (flag: string) =>
        `The --${flag} flag does not apply to the answers you gave.`,
    [SeedcordErrorCode.CreateInvalidAnswer]: (flag: string, reason: string) => `--${flag}: ${reason}`,
    // node's parseArgs message ends on an unclosed quote
    [SeedcordErrorCode.CreateBadUsage]: (reason: string) => `${reason}\nRun with --help for the flag list.`,
    [SeedcordErrorCode.CreateTargetNotEmpty]: (target: string) =>
        `${paint.path(target)} already has files in it. Pick an empty directory or a name that does not exist yet.`,
    [SeedcordErrorCode.CreateStepFailed]: (command: string, reason: string) =>
        `${paint.bold(command)} failed.\n${reason}`,

    [SeedcordErrorCode.MakeInvalidName]: (name: string) =>
        `${paint.bold(JSON.stringify(name))} can't be a file name. Start it with a letter and use only letters, digits, spaces, - and _, like ${paint.bold('RollDice')}. Put folders in front with /, like ${paint.bold('fun/RollDice')}.`,
    [SeedcordErrorCode.MakeImportOfUnmatched]: (template: string, folder: string, count: number) =>
        `${paint.bold(`importOf "${folder}"`)} in the ${paint.bold(template)} template needs exactly one ${paint.path('.hbs')} file in the template's ${paint.path(folder)} folder. That folder holds ${count}. Point importOf at a folder with one template file.`,
    [SeedcordErrorCode.MakeValueUsedTwoWays]: (
        template: string,
        value: string,
        first: 'text' | 'list' | 'object',
        second: 'text' | 'list' | 'object'
    ) => {
        const uses = {
            text: 'prints it',
            list: `loops over it with ${paint.bold('#each')}`,
            object: `reads a field from it, like ${paint.bold(`${value}.name`)}`
        };
        return `The ${paint.bold(template)} template uses ${paint.bold(value)} two ways. In one place it ${uses[first]}, and in another it ${uses[second]}. Give one of the two uses its own name.`;
    },
    [SeedcordErrorCode.MakeTemplateFailed]: (file: string, from: string, reason: string) =>
        `Handlebars could not render ${paint.path(file)} from ${paint.bold(from)}.\n${reason}\nFix that template file.`,
    [SeedcordErrorCode.MakeLookupDynamicKey]: (template: string, value: string) =>
        `The ${paint.bold(template)} template calls ${paint.bold('lookup')} on ${paint.bold(value)} without a quoted key. seedcord make can't tell which field of ${paint.bold(value)} to ask for. Give lookup a quoted key like ${paint.bold(`{{lookup ${value} "title"}}`)}, or map the value in a helper under ${paint.bold('make.helpers')} in seedcord.config.ts.`,
    [SeedcordErrorCode.MakeNeedsTerminal]: () =>
        `${paint.bold('seedcord make')} asks for a template, a name and each value in a terminal. Run it from a terminal with ${paint.bold('CI')} unset.`,
    [SeedcordErrorCode.MakeNoTemplates]: (folder: string) =>
        `Couldn't find templates in ${paint.path(folder)} or in the installed plugins. Each folder inside ${paint.path(folder)} is one template. ${paint.sky(PRODUCTION_SITES.guide.at('tooling/make'))} shows how to write one and where to copy the starters from.`,
    [SeedcordErrorCode.MakePathTaken]: (path: string, takenByTemplate?: string) =>
        takenByTemplate === undefined
            ? `${paint.path(path)} already exists. Pick another name, or delete that file first.`
            : `Two files of the ${paint.bold(takenByTemplate)} template would both be written to ${paint.path(path)}. Pick a name that keeps them apart, or give the files different names in the template.`,
    [SeedcordErrorCode.MakePartialCallsItself]: (template: string, partial: string) =>
        `The ${paint.bold(partial)} partial in the ${paint.bold(template)} template calls itself. seedcord make asks for every value before it writes a file, so it can't tell how many times the partial calls itself. Write out each level the template needs.`,

    [SeedcordErrorCode.TestingRouteUnknown]: (method: string, path: string, fields: readonly string[] = []) =>
        `${paint.bold('@seedcord/testing')} can't answer ${paint.sky(`${method} ${path}`)}${fields.length > 0 ? ` with ${allOf.format(fields.map((field) => paint.bold(field)))}` : ''} yet. Answer it in this test with ${paint.bold(`discord.route('${method}', '${path}', () => ({ ... }))`)}.`,
    [SeedcordErrorCode.TestingFieldUnknown]: (fields: readonly string[]) =>
        `Discord's API spec doesn't list the ${isOne(fields.length) ? 'field' : 'fields'} ${allOf.format(fields.map((field) => paint.bold(field)))} for this request. Discord ignores a field it doesn't have. Check the spelling. If the field is new, ${paint.bold('@seedcord/testing')} might need an update.`,
    [SeedcordErrorCode.TestingBotStillBusy]: (action: string, ms: number) =>
        `The bot was still working ${(ms / 1000).toFixed(1)}s after ${action}. This includes work passed to ${paint.bold('waitUntil()')}. If a handler waits on a timer, skip that wait with ${paint.bold('await discord.advance(ms)')}. An action that returns after the wait has to start without ${paint.bold('await')}, and you await it after the jump. If it waits on another service, check that the service answers in tests. If it's only slow, give the test a longer ${paint.bold('timeout')}.`,
    [SeedcordErrorCode.TestingUnexpectedErrors]: (errors: readonly string[]) =>
        `The bot hit ${counted(errors.length, 'error', 'errors')} that this test didn't expect.\n\n${errors.join('\n')}\n\nIf the test is about ${isOne(errors.length) ? 'that error' : 'one of them'}, pass its code or part of its message to ${paint.bold('discord.expectError()')} after the action that causes it.`,
    [SeedcordErrorCode.TestingExpectedErrorMissing]: (wanted: string, seen: readonly string[]) =>
        `The test expected ${wanted}, and the bot ${seen.length === 0 ? `didn't hit an error. Call ${paint.bold('discord.expectError()')} after the action that causes it` : `only hit ${allOf.format(seen)}`}.`,
    [SeedcordErrorCode.TestingCommandUnknown]: (command: string, deployed: readonly string[]) =>
        `The bot didn't deploy ${paint.sky(command)}. ${deployed.length === 0 ? `It didn't deploy any commands. Check ${paint.bold('bot.commands.path')} in the bot's config.` : `It deployed ${allOf.format(deployed.map((name) => paint.sky(name)))}.`}`,
    [SeedcordErrorCode.TestingCommandHidden]: (command: string, who: string, reason: string) =>
        `Discord doesn't show ${paint.sky(command)} to ${paint.bold(who)}. ${reason}`,
    [SeedcordErrorCode.TestingOptionInvalid]: (command: string, option: string, reason: string) =>
        `Discord wouldn't send ${paint.sky(command)} with that ${paint.bold(option)}. ${reason}`,
    [SeedcordErrorCode.TestingComponentMissing]: (wanted: string, where: string, present: readonly string[]) =>
        `${wanted} isn't on ${where}. ${present.length === 0 ? "It doesn't have any." : `It has ${allOf.format(present)}.`}`,
    [SeedcordErrorCode.TestingComponentUnusable]: (component: string, reason: string) =>
        `People can't use ${component} like that. ${reason}`,
    [SeedcordErrorCode.TestingReplyMissing]: (wanted: string, action: string, got: string) =>
        `The bot didn't send ${wanted} after ${action}. ${got}`,
    [SeedcordErrorCode.TestingNotReceived]: (what: string, reason: string) =>
        `This bot doesn't receive ${paint.bold(what)}. ${reason}`,
    [SeedcordErrorCode.TestingRequestRefused]: (what: string, status: number, body: string) =>
        `The bot answered ${what} with ${paint.bold(String(status))}${body === '' ? '' : ` and ${quoted(body)}`}. Discord counts that as a failure.`,
    [SeedcordErrorCode.TestingPluginMissing]: () =>
        `${paint.bold('@seedcord/testing')} can't find your bot. Add ${paint.bold('seedcord()')} from ${paint.bold('@seedcord/testing/vitest')} to ${paint.bold('plugins')} in ${paint.path('vitest.config.ts')}.`,
    [SeedcordErrorCode.TestingSetupInvalid]: (reason: string) => reason,
    [SeedcordErrorCode.TestingHandlerMissing]: (used: { routeId: string } | { kind: string; customId: string }) =>
        'customId' in used
            ? `The bot doesn't have a handler for the ${used.kind} with the custom id ${paint.sky(used.customId)}. Check that id, the route in the handler's decorator, and that its file is in the ${paint.bold('bot.interactions.path')} folder. If your own collector answers it, add the id to ${paint.bold('bot.interactions.ignoreCustomIds')}.`
            : `The bot doesn't have a handler for ${paint.sky(used.routeId)}. Check the route in the handler's decorator, and that its file is in the ${paint.bold('bot.interactions.path')} folder.`,
    [SeedcordErrorCode.TestingWorkCancelled]: (what: string, seconds: number) =>
        `The bot was still working more than ${seconds} seconds after it answered ${what}. Cloudflare cancels that work in production. Finish it sooner, or send it to a Cloudflare Queue.`
} satisfies Record<SeedcordErrorCode, (...args: never[]) => string>;

/** @internal */
export type SeedcordErrorArguments<Code extends SeedcordErrorCode> = Parameters<(typeof messages)[Code]>;

/** @internal */
export function formatSeedcordErrorMessage<Code extends SeedcordErrorCode>(
    code: Code,
    args?: SeedcordErrorArguments<Code>
): string {
    const formatter = messages[code];
    const resolvedArgs = (args ?? []) as unknown[];
    return (formatter as (...params: unknown[]) => string)(...resolvedArgs);
}
