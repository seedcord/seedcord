/* eslint-disable no-magic-numbers */

/**
 * All Seedcord error codes.
 */
export enum SeedcordErrorCode {
    /** Two or more configured emojis failed to resolve at startup. */
    ConfigEmojiUnresolved = 1001,
    /** A configured emoji is neither a name nor a `[name, guildId]` pair. */
    ConfigEmojiInvalid = 1002,
    /** The application or guild a configured emoji points at doesn't have an emoji with that name. */
    ConfigEmojiNotFound = 1003,
    /** Reading the emojis of the application or guild a configured emoji points at failed. */
    ConfigEmojiSourceUnreadable = 1004,
    /** Discord can't find a webhook at a configured URL because it was deleted or the id or token is wrong. */
    ConfigWebhookNotFound = 1005,
    /** A required environment variable is unset. */
    ConfigMissingEnv = 1006,
    /** An environment variable is set to a value seedcord cannot use. */
    ConfigInvalidEnv = 1007,
    /** A command that runs in guilds is registered without the `Guilds` intent, which discord.js needs to cache guilds. */
    MissingGuildsIntent = 1008,
    /** The running Node or Bun is older than the range seedcord declares in `engines`. */
    UnsupportedRuntimeVersion = 1009,
    /** An edge config sets a REST sweeper interval. */
    ConfigEdgeRestSweeper = 1010,
    /** Another process already listens on the port seedcord tries to listen on. */
    PortInUse = 1011,
    /** A file in the emojis folder can't become an emoji. */
    ConfigEmojiFileUnusable = 1012,
    /** The emojis folder has two or more problems, like a file that can't become an emoji or two files with one name. */
    ConfigEmojiFolderInvalid = 1013,

    /** A startup task was added or removed while startup ran, or added after it finished. */
    LifecycleTaskChangeRejected = 1101,
    /** A lifecycle call got a phase that is not a member of `StartupPhase` or `ShutdownPhase`. */
    LifecycleUnknownPhase = 1102,
    /** One or more tasks failed during a startup phase. */
    LifecyclePhaseFailures = 1103,
    /** A lifecycle task ran past its timeout. */
    LifecycleTaskTimeout = 1104,
    /** A host whose startup failed was started again. */
    LifecycleRestartAfterFailure = 1105,
    /** A shutdown deadline or a plugin's lifecycle timeout is zero, negative, or not finite. */
    LifecycleInvalidTimeout = 1106,

    /** A process runs one Seedcord at a time. Shut the first one down before you construct another. */
    CoreSingletonViolation = 1201,
    /** A plugin was attached after the bot started. */
    CorePluginAfterInit = 1202,
    /** A plugin was attached under a key another plugin already uses. */
    CorePluginKeyExists = 1203,
    /** The bot's own role is missing from the guild's role cache. */
    CoreBotRoleMissing = 1204,
    /** seedcord could not import a file in the bot or in the CLI. */
    CoreImportFailed = 1206,
    /** A file or folder that seedcord reads could not be read. */
    CorePathUnreadable = 1207,
    /** A plugin was attached under a key that the framework logs on. */
    CorePluginReservedChannel = 1208,
    /** The application id was read before startup resolved it. */
    CoreApplicationUnavailable = 1209,
    /** A generated accessor like `Emojis` or `Commands` was read for a key without a value yet. */
    CoreAccessorUnresolved = 1210,
    /** A shutdown task was added on an edge bot. Cloudflare stops an isolate without a shutdown hook. */
    CoreLifecycleUnavailable = 1211,
    /** A command registers to the `'config'` guilds while `commands.guilds` is empty. */
    CoreCommandGuildsEmpty = 1213,
    /** Discord refused the command deploy for one guild. */
    CoreCommandGuildDeployFailed = 1214,
    /** A plugin was attached under a group name the bot already uses. */
    CorePluginGroupTaken = 1215,
    /** A plugin was attached at a name that holds a group of plugins. */
    CorePluginKeyHoldsGroup = 1216,
    /** A plugin key is empty, has an empty part, or has more than one dot. */
    CorePluginKeyMalformed = 1217,
    /** An attached plugin extends the `Plugin` class of a different copy of `@seedcord/core`. */
    CorePluginFromOtherCore = 1218,
    /** A folder or the `build.start` file is outside `root`. */
    CorePathOutsideRoot = 1219,
    /** A plugin declares a transport or runtime the bot doesn't use. */
    CorePluginScopeMismatch = 1220,
    /** A node http bot got a request through `fetch` before `start()` was called. */
    CoreFetchBeforeStart = 1221,
    /** An edge worker got a POST without the ids that `seedcord build` writes into it. */
    CoreEdgeUnbuilt = 1222,
    /** A relative folder was read in a process that never got the bot's `root`. */
    CoreDirectoryRootUnknown = 1223,
    /** Discord refused the global command deploy. */
    CoreCommandGlobalDeployFailed = 1224,
    /** A built bot read a folder that was missing from `root` when `seedcord build` ran. */
    CoreDirectoryNotBuilt = 1225,
    /** A webhook sender was constructed with a URL that is not a Discord webhook URL. */
    CoreWebhookUrlInvalid = 1226,
    /** Reading from Discord with the bot token failed, like the application, its public key, or its commands. */
    CoreDiscordReadFailed = 1227,
    /** Two routes, commands, migrations, customId fields, or dispatch members have the same name, or two code files build to the same file. */
    CoreDuplicateName = 1228,
    /** A Vite plugin from `vitePlugins` threw while Vite started or loaded a file, or failed when seedcord called `vitePlugins`. */
    CoreVitePluginThrew = 1229,
    /** `readFiles` read a folder that `files` in `seedcord.config.ts` doesn't list. */
    CoreDirectoryNotListed = 1230,
    /** A folder is inside one that `seedcord build` skips, like a dot-folder, `node_modules`, `outDir` or the logs folder. */
    CoreDirectorySkipped = 1231,
    /** `collection.entries()` ran on a Keyv store in `config.kv` that can't list its keys. */
    CoreKvKeysUnsupported = 1232,
    /** `this.kv` or `this.around()` ran on a plugin that `attach()` didn't build. */
    CorePluginOutsideAttach = 1233,
    /** The driver in `config.kv` threw, or reported a write as failed. */
    CoreKvDriverFailed = 1234,
    /** The bot's own member is missing from the guild's member cache. */
    CoreBotMemberMissing = 1235,
    /** A module from a build read its path, but the build's `index.mjs` didn't run first. */
    CoreBuiltModuleRanDirectly = 1236,
    /** `JSON.stringify` threw on a record passed to a kv collection's `set()` or `update()`, like one with a circular reference. */
    CoreKvUnserializable = 1237,
    /** A plugin's `dispatchMembers` has a key that seedcord uses too, like `reply`. */
    CorePluginMemberReserved = 1238,
    /** The handler didn't run because a function in a plugin's `dispatchMembers` threw. */
    CorePluginMemberThrew = 1239,
    /** A plugin with `dispatchMembers` or `contributes` is attached twice. Both copies would add the same things. */
    CorePluginAttachedTwice = 1240,
    /** A plugin's `fetch` read or locked the request body without answering the request. */
    CorePluginFetchReadBody = 1241,
    /** `core.url` was read while `server.url` is unset. */
    CoreServerUrlUnset = 1242,
    /** `server.url` isn't an http or https address. */
    CoreServerUrlInvalid = 1243,
    /** `Plugin.of()` can't return a plugin because the object's class isn't in any `contributes` list on its bot. */
    CorePluginOfNotContributed = 1244,
    /** `SomePlugin.of()` got an object whose class another plugin lists in `contributes`. */
    CorePluginOfOtherPlugin = 1245,
    /** A contributed class points at an attach key, but the bot doesn't have a plugin there. This is a bug in seedcord. */
    CorePluginKeyUnattached = 1246,
    /** A plugin's around hook, like `aroundDispatch`, threw. An error that `next()` rejected with never raises this. */
    CorePluginAroundThrew = 1247,
    /** A plugin's around hook didn't call `next()`, called it twice, or returned before `next()` settled. */
    CorePluginAroundNext = 1248,
    /** A kv collection read a record that isn't valid JSON, like a file that another process was still writing. */
    CoreKvUnparsable = 1249,
    /** A kv collection read JSON that isn't one of its records, like a value something else wrote under its key. */
    CoreKvNotARecord = 1250,
    /** A kv collection's `set()` or `update()` got a ttl that isn't a finite number, like `Infinity`. */
    CoreKvTtlInvalid = 1251,
    /** A kv collection's `update()` gave up because other processes kept writing the record first. */
    CoreKvUpdateContended = 1252,
    /** The `table` passed to `D1Driver` isn't a plain SQL name. */
    CoreKvTableNameInvalid = 1253,
    /** The installed `@discordjs/rest` changed the private route template that `aroundRest` events read. */
    CoreRestRouteUnavailable = 1254,

    /** A command class has `@RegisterCommand` twice. */
    DecoratorCommandAlreadyRegistered = 1301,
    /** `@RegisterCommand('global')` was given guild ids. */
    DecoratorCommandGlobalWithGuilds = 1302,
    /** `@RegisterCommand('guild')` was given no guild ids. */
    DecoratorCommandGuildWithoutGuilds = 1303,
    /** A middleware decorator sets a priority that is not a finite number. */
    DecoratorInvalidMiddlewarePriority = 1304,
    /** A `WebhookLog` subclass is missing its `@WebhookUrl` decorator. */
    DecoratorWebhookUrlMissing = 1305,
    /** A middleware decorator got an empty filter array. */
    DecoratorEmptyMiddlewareFilter = 1306,
    /** `@Subscribe`, `@RegisterEvent`, or a component route decorator lists the same key or customId prefix twice. */
    DecoratorDuplicateKey = 1307,

    /** A reply method was called in an ack state where Discord rejects it. */
    ReplyIllegalAckState = 1501,
    /** A reply component threw while seedcord serialized it. */
    ReplyComponentSerialization = 1502,
    /** `edit()` got a message that the interaction did not send. */
    ReplyForeignEditTarget = 1503,
    /** `update()` or `deferUpdate()` was called on a modal that doesn't have a source message. */
    ReplyUpdateWithoutSource = 1504,
    /** Discord's response to a `withResponse` callback doesn't include a message. */
    ReplyCallbackMissingMessage = 1505,

    /** A customId prefix is empty, or holds a colon or a control character. */
    CustomIdInvalidPrefix = 1601,
    /** A customId field name looks like an integer. JS reorders integer keys. */
    CustomIdReservedFieldName = 1602,
    /** A `oneOf()` or `someOf()` field was declared without choices. */
    CustomIdEmptyChoices = 1603,
    /** An `int()` field was declared with a min greater than its max. */
    CustomIdInvalidBounds = 1604,
    /** `encode()` got a value that doesn't fit its field. */
    CustomIdValueRejected = 1605,
    /** An encoded customId is longer than the 100 characters Discord allows. */
    CustomIdWireTooLong = 1606,
    /** A component handler is missing the route decorator that matches its base. */
    CustomIdHandlerRouteMissing = 1607,
    /** A handler's `match()` doesn't have a case for the current route, field, event, or command. */
    MatchCaseMissing = 1608,
    /** Discord sent an autocomplete payload without a focused option. */
    AutocompleteNoFocusedOption = 1610,
    /** The submitted modal doesn't have a field with the requested custom id. */
    ModalFieldNotFound = 1611,
    /** A modal field getter was called on a field of another kind. */
    ModalFieldWrongKind = 1612,
    /** A modal field read as required doesn't have a value picked. */
    ModalFieldEmpty = 1613,
    /** A channel select returned a channel whose type the `getSelectedChannels()` call excludes. */
    ModalFieldChannelType = 1614,
    /** A customId was encoded under an older shape of the same definition. */
    CustomIdWireStale = 1615,
    /** A customId is corrupt, truncated, or was encoded by a different definition. */
    CustomIdWireInvalid = 1616,
    /** `dispatch.require()` was called for a key that nothing set on this dispatch. */
    DispatchStateMissing = 1617,

    /** A duration string doesn't parse, or a duration is zero, negative, or not finite. */
    InvalidDuration = 1701,

    /** A paginator got a `perPage` that is not a positive integer. */
    PaginationInvalidPerPage = 1801,
    /** A control row is empty or holds more than the five buttons Discord allows. */
    PaginationControlCount = 1802,
    /** A control row lists the same control twice. Its two buttons would share a custom_id. */
    PaginationDuplicateControls = 1803,

    /** A color value doesn't resolve to a Discord color integer. */
    ColorUnresolvable = 1901,
    /** A resolved color is outside Discord's range of 0x000000 to 0xffffff. */
    ColorOutOfRange = 1902,

    /** `renderTable` got a `maxWidth` or `padding` outside the values it accepts. */
    UtilTableOptionInvalid = 1951,
    /** `assertNever` ran with a value that its types ruled out. */
    UtilUnhandledUnionMember = 1952,

    /** `WinstonFileSink` got a `filename` with a folder in it. File logs always go in the logs folder. */
    LoggerFileNameHasFolder = 1971,

    /** A plugin's constructor called `rejectOptions` on the options it got. */
    PluginOptionsRejected = 2001,
    /** Two or more plugins threw while disposing. */
    PluginDisposeFailures = 2002,
    /** A plugin service class is missing the decorator that registers it. */
    PluginServiceDecoratorMissing = 2003,
    /** A plugin member, like `services` or `connection`, was read before `init()` finished or after `dispose()`. */
    PluginNotReady = 2004,
    /** A plugin could not connect to the service it wraps. */
    PluginConnectionFailed = 2005,
    /** A plugin could not close its connection cleanly during shutdown. */
    PluginDisconnectFailed = 2006,

    /** Mongoose threw while building a model, usually for a duplicate model name or a missing schema. */
    PluginMongooseModelCreationFailed = 2101,
    /** A mongoose service was registered with an empty model name. */
    PluginMongooseModelNameMissing = 2102,

    /** A kysely service class doesn't have a table. */
    PluginKyselyServiceTableMissing = 2201,
    /** A migration run got a step count that is not a non-negative integer. */
    PluginKyselyInvalidStepCount = 2202,
    /** A migration run got a direction other than `up` or `down`. */
    PluginKyselyUnknownDirection = 2203,
    /** A file in the migrations folder doesn't export an `up` function. */
    PluginKyselyInvalidMigrationModule = 2204,
    /** A migration failed with a thrown value that is not an `Error`. */
    PluginKyselyNonErrorFailure = 2205,

    /** A `Tasks` method got a task class that its `path` did not load. */
    PluginTasksNotLoaded = 2301,
    /** croner rejected a task's cron pattern. */
    PluginTasksInvalidPattern = 2302,
    /** A task option, the plugin's `timezone`, or the `at` passed to `schedule` has a value that the plugin can't use. */
    PluginTasksInvalidOption = 2303,
    /** `pause`, `resume`, or `nextRun` got a task without a cron pattern. */
    PluginTasksPatternMissing = 2304,
    /** `schedule` got an `at` number from before 2000, which is likely seconds or a missing value. */
    PluginTasksAtTooEarly = 2305,
    /** `schedule` got an `in` that ends past the last date a `Date` can hold. */
    PluginTasksDurationTooLong = 2306,
    /** A `Tasks` method got a class whose task key belongs to a different loaded class. */
    PluginTasksKeyTaken = 2307,
    /** A `.ftl` file under the i18n plugin's `dir` has a line Fluent can't parse. */
    PluginI18nSyntax = 2401,
    /** A locale file's name under the i18n plugin's `dir` isn't one of Discord's locale codes. */
    PluginI18nNotALocale = 2402,
    /** A locale file has a message, variable, or attribute that the base locale's file doesn't have. */
    PluginI18nNotInBase = 2403,
    /** The i18n plugin's `dir` doesn't have a file for its base locale. */
    PluginI18nBaseMissing = 2404,
    /** A `t()` call has a key that no `.ftl` file has, usually because codegen hasn't run since the files changed. */
    PluginI18nOutOfDate = 2405,
    /** A locale's command translations have a name that isn't on any command, option, choice, or menu. */
    PluginI18nUnknownCommand = 2406,
    /** A `.ts` file under the i18n plugin's `dir` doesn't export `commandTranslations(...)` as its default. */
    PluginI18nNotTranslations = 2407,
    /** A translated command name, description, or choice name breaks one of Discord's rules for it. */
    PluginI18nDiscordRejects = 2408,
    /**
     * A locale's `.ftl` file uses a term like `{ -brand }`, or another message,
     * without defining it in that file. A definition in another locale's file doesn't count.
     */
    PluginI18nMissingReference = 2409,
    /** Fluent threw while `t()` formatted a message, like for a variable that the call didn't pass. */
    PluginI18nFormatFailed = 2410,
    /** Two or more command translation files have problems. Each one is in the error's `errors`. */
    PluginI18nCommandProblems = 2411,

    /** A call as a user needs that user to log in with Discord again. */
    PluginOAuthLoginNeeded = 2501,
    /** Discord didn't return a user for a finished login because its authorize link didn't request `identify`. */
    PluginOAuthIdentifyMissing = 2502,
    /** The OAuth plugin started on a bot whose `kv` keeps everything in memory. */
    PluginOAuthTokensInMemory = 2503,
    /** Discord refused the client secret on a token call. */
    PluginOAuthSecretRefused = 2504,

    /** A Linked Roles `values` function returned something that the plugin can't send to Discord. */
    PluginLinkedRolesValueRejected = 2601,
    /** `push()` or `clear()` was called on a Linked Roles plugin that doesn't keep tokens. */
    PluginLinkedRolesTokensNotKept = 2602,

    /** Someone pressed Ctrl-C at a prompt in `seedcord` or `create-seedcord`. */
    CliCancelled = 3001,

    /** The seedcord config file's default export is not an object. */
    CliConfigInvalidExport = 3101,
    /** No seedcord config file exists in the folder the CLI searched. */
    CliConfigNotFound = 3102,
    /** A file that the seedcord config's `instance`, `build.start`, or `preload` points at doesn't exist. */
    CliFileNotFound = 3103,
    /** The instance file's default export is not a constructed `Seedcord`. */
    CliInstanceInvalid = 3104,
    /** The bot threw during startup. */
    CliStartFailed = 3105,
    /** `build.tsconfig` points at a missing file, or it is unset and the config's folder doesn't have a `tsconfig.json`. */
    CliTsconfigNotFound = 3106,
    /** `seedcord build` found type errors. */
    CliBuildFailed = 3107,
    /** `commands clean` or `commands purge` ran without a flag that picks where it deletes. */
    CliNoScopeGiven = 3108,
    /** cloudflared never reported a quick tunnel hostname. */
    CliTunnelUrlUnavailable = 3109,
    /** Discord rejected the tunnel URL as an interactions endpoint or a webhook events URL. */
    CliTunnelNotVerified = 3110,
    /** The tunnel URL never answered its health probe. */
    CliTunnelUnreachable = 3111,
    /** A field in the seedcord config is missing or has the wrong shape. */
    CliConfigInvalidField = 3112,
    /** A class carrying `@RegisterCommand` threw while seedcord constructed it. */
    CliCommandConstructorThrew = 3113,
    /** Vite threw while bundling the bot. */
    CliBundleFailed = 3114,
    /** `build.outDir` is `root` or a folder that contains it. */
    CliConfigOutDirDeletesRoot = 3115,
    /** The project is missing a dev dependency the CLI runs, like `typescript` or `@cloudflare/vite-plugin`. */
    CliDependencyMissing = 3116,
    /** `build.outDir` already has other files in it. */
    CliBuildOutDirNotEmpty = 3117,
    /** One CLI step found two or more problems. Each one is in the error's `errors`. */
    CliProblems = 3118,
    /** `seedcord codegen --check` found the committed augmentations out of date. */
    CliCodegenOutOfDate = 3119,
    /** A file or folder in the project has a `#` in its path. */
    CliPathHasHash = 3120,
    /** An edge bot's tsconfig is missing the `workerd` condition. */
    CliEdgeWithoutWorkerdCondition = 3121,
    /** A bot with no `cloudflare.config.ts` sets the `workerd` condition in its tsconfig. */
    CliWorkerdConditionWithoutCloudflareConfig = 3122,
    /** TypeScript could not read the project's tsconfig, or Cloudflare's config loader could not read `cloudflare.config.ts`. */
    CliConfigFileUnreadable = 3123,
    /** The CLI could not start the TypeScript compiler. */
    CliTypescriptNotStarted = 3124,
    /** A config file sets a field that this bot can't set, like `entrypoint` in an edge bot's `cloudflare.config.ts`. */
    CliConfigFieldUnused = 3125,
    /** An edge bot's `compatibilityDate` is older than Cloudflare's Node compat default, and the config doesn't set a flag that turns it on. */
    CliEdgeCompatDateTooOld = 3126,
    /** An edge bot sets `no_nodejs_compat`. */
    CliEdgeNodeCompatOff = 3127,
    /** The build could not start the edge worker in workerd. */
    CliEdgeBootFailed = 3128,
    /** An edge bot's `root` holds its seedcord config. */
    CliEdgeRootHoldsConfig = 3129,
    /** An edge build found commands in code that don't have a deployed id on Discord. */
    CliEdgeCommandsNotDeployed = 3130,
    /** Something called the dev runtime before `start()` finished or after `stop()`. This is a bug in seedcord. */
    CliDevRuntimeNotRunning = 3131,
    /** `seedcord commands deploy` didn't find a command because the bot doesn't set `commands.path` and the plugins don't contribute one. */
    CliDeployNoCommandsFolder = 3132,
    /** A command that asks first ran without `--yes`, outside a terminal or with `CI` set. */
    CliNeedsYes = 3133,
    /** A class carrying `@RegisterCommand` builds a component that is not a command or a context menu. */
    CliCommandNotACommand = 3134,
    /** A command failed on some of its items and warned about each one. */
    CliSomeFailed = 3135,
    /** The CLI ran on Bun for an edge bot. */
    CliEdgeOnBun = 3136,
    /** An edge bot's `cloudflare.config.ts` doesn't set `worker`. */
    CliEdgeNoWorker = 3137,
    /** The running `seedcord` is a different install from the project's own. */
    CliNotProjectInstall = 3138,
    /** Vite's environments leave out the one seedcord runs the bot in. */
    CliViteEnvironmentMissing = 3139,
    /** A folder that `files` in `seedcord.config.ts` lists is missing or is a file. */
    CliListedFolderUnusable = 3140,
    /** Another `seedcord dev` already runs a bot on the same Discord application. */
    CliDevAlreadyRunning = 3141,
    /** The folder that holds the dev session locks belongs to another user. */
    CliDevLockFolderNotOwned = 3142,
    /** A plugin's `codegen()` threw. */
    CliPluginCodegenThrew = 3143,
    /** A plugin class with a `codegen()` is missing its `static readonly id`. */
    CliPluginCodegenNoId = 3144,
    /** A plugin's `codegen()` returned a value that codegen can't write as a type. */
    CliPluginCodegenValue = 3145,
    /** Two attachments of one plugin class returned different values at one key from `codegen()`. */
    CliPluginCodegenConflict = 3146,
    /** The text passed to `seedcord ask` isn't a question the guide search accepts. */
    CliAskBadQuestion = 3147,
    /** The guide search refused `seedcord ask` until a search limit resets. */
    CliAskHasToWait = 3148,
    /** The guide search failed for a reason other than a search limit. */
    CliAskFailed = 3149,
    /** The bot comes from a version of `@seedcord/gateway` or `@seedcord/http` that this CLI can't load. */
    CliHostContractMismatch = 3150,
    /** `seedcord emojis` got a name that the emojis folder or Discord doesn't have. */
    CliEmojiNameUnknown = 3151,
    /** A flag or command that opens a picker ran without a terminal, or with `CI` set. */
    CliPickerNeedsTerminal = 3152,
    /** Discord's CDN didn't send an emoji's image to `seedcord emojis pull`. */
    CliEmojiDownloadFailed = 3153,
    /** A replace in `seedcord emojis push` failed, and putting the old emoji back failed too. */
    CliEmojiRollbackFailed = 3154,
    /** A node bot with pages has a `client` folder of bot code in `root`, which builds into the folder that serves the pages. */
    CliBuildClientFolderTaken = 3155,
    /** A bot with pages has `public/assets` or a page under `assets/`, which share a URL path with the hashed files that browsers cache for a year. */
    CliAssetsPathTaken = 3156,
    /** A Vite plugin set `base` to something other than `/`, and seedcord serves pages from the bot's root. */
    CliViteBaseUnsupported = 3157,
    /** `client.dir` in `seedcord.config.ts` is outside the config's folder, is that folder, or holds `root`. */
    CliClientDirUnusable = 3158,
    /** `seedcord dev` without a terminal saw a preload change. Only a new dev process can load it. */
    CliDevQuitRequired = 3159,
    /** Yarn runs the CLI with Plug'n'Play. Plug'n'Play installs packages without a `node_modules` folder. */
    CliYarnPnp = 3160,

    /** A flag answers a question that the earlier answers skip. */
    CreateFlagNotApplicable = 3201,
    /** A flag has a value that its question rejects. */
    CreateInvalidAnswer = 3202,
    /** The command line did not parse. */
    CreateBadUsage = 3203,
    /** The target path already has files in it. */
    CreateTargetNotEmpty = 3204,
    /** A command that create-seedcord ran exited non-zero. */
    CreateStepFailed = 3205,

    /** The name given to `seedcord make` can't become a file name. */
    MakeInvalidName = 3301,
    /** A template calls `importOf` on a folder that doesn't hold exactly one template file. */
    MakeImportOfUnmatched = 3302,
    /** A template uses one value as two of text, a list, and an entry with fields. */
    MakeValueUsedTwoWays = 3303,
    /** Handlebars could not parse or render a template file. */
    MakeTemplateFailed = 3304,
    /** A template calls `lookup` with an unquoted key. */
    MakeLookupDynamicKey = 3305,
    /** `seedcord make` ran without a terminal to ask its questions in. */
    MakeNeedsTerminal = 3306,
    /** `seedcord make` didn't find templates in the bot or its plugins. */
    MakeNoTemplates = 3307,
    /** A path `seedcord make` would write to is taken, by a file on disk or by another file of the same template. */
    MakePathTaken = 3308,
    /** A template's partial calls itself. `seedcord make` can't tell how many levels to ask for. */
    MakePartialCallsItself = 3309,

    /** A test, or the bot in it, called a Discord route that `@seedcord/testing` can't answer. */
    TestingRouteUnknown = 3401,
    /** A request to Discord had a field that isn't in Discord's API spec. */
    TestingFieldUnknown = 3402,
    /** A handler was still running long after a test acted, and it wasn't waiting for a user. */
    TestingBotStillBusy = 3403,
    /** A test ended with errors in the bot that it didn't expect. */
    TestingUnexpectedErrors = 3404,
    /** A test expected an error that the bot didn't hit. */
    TestingExpectedErrorMissing = 3405,
    /** A test ran a command that the bot didn't deploy. */
    TestingCommandUnknown = 3406,
    /** A test ran a command that Discord hides from that person or in that channel. */
    TestingCommandHidden = 3407,
    /** A test passed a command option that Discord wouldn't send. */
    TestingOptionInvalid = 3408,
    /** A test used a button, select menu, or modal field that isn't there. */
    TestingComponentMissing = 3409,
    /** A test clicked a disabled button, picked an option that a select menu doesn't have, or broke a modal field's limits. */
    TestingComponentUnusable = 3410,
    /** A test read a part of a reply that the bot didn't send. */
    TestingReplyMissing = 3411,
    /** A test sent something that this bot's transport doesn't receive. */
    TestingNotReceived = 3412,
    /** The bot refused a signed request from `@seedcord/testing`. */
    TestingRequestRefused = 3413,
    /** A test ran without the `seedcord()` plugin in its Vitest config. */
    TestingPluginMissing = 3414,
    /**
     * Discord or `@seedcord/testing` doesn't allow what a test asked for. A bot can also cause this by using something
     * that isn't in the fake Discord, like a voice connection. The message has the reason.
     */
    TestingSetupInvalid = 3415,
    /** Someone used a command, button, select menu, or modal that the bot doesn't have a handler for. */
    TestingHandlerMissing = 3416,
    /** An edge bot was still working when Cloudflare would have cancelled its work. */
    TestingWorkCancelled = 3417
}
