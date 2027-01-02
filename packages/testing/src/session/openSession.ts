import { requestScope } from '@seedcord/core/internal';
import { paint, SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { Logger } from '@seedcord/logger';
import { HostAugmentTarget } from '@seedcord/types/internal';
import { GatewayIntentBits } from 'discord-api-types/v10';
import { lowerCase } from 'es-toolkit/string/lowerCase';

import { Activity } from '#src/connect/Activity';
import { HttpConnection } from '#src/connect/HttpConnection';
import { Signer } from '#src/connect/Signer';
import { Discord } from '#src/discord/Discord';
import { setupProblem } from '#src/setupProblem';

import { BotErrors } from './BotErrors';
import { callDiscord } from './network';
import { TEST_APPLICATION_ID, TEST_ENV } from './testApplication';
import { TestSession } from './TestSession';

import type { Connection } from '#src/connect/Connection';
import type { HttpBot } from '#src/connect/HttpConnection';
import type { BotProject } from './BotProject';
import type { BotRun } from './TestSession';
import type { Seedcord as GatewayBot } from '@seedcord/gateway';
import type { Core as HttpCore } from '@seedcord/http';
import type { ILogSink, LoggerConfig } from '@seedcord/types';

type AnyBot = GatewayBot | (HttpBot & HttpCore & { readonly [HostAugmentTarget]: '@seedcord/http' });

// for a bot that doesn't set server.url
const FALLBACK_URL = 'http://localhost';

interface ConnectionParts extends Pick<BotProject, 'privilegedIntents'> {
    readonly discord: Discord;
    readonly activity: Activity;
    readonly signer: Signer;
    onGap(error: Error): void;
    onLateWork(error: Error): void;
}

export async function openSession(project: BotProject, busyLimitMs: () => number): Promise<TestSession> {
    const errors = new BotErrors();
    const onGap = (error: Error): void => errors.addGap(error);
    const signer = await Signer.create();
    let activity: Activity | undefined;
    const discord = new Discord({
        applicationId: TEST_APPLICATION_ID,
        publicKey: signer.publicKey,
        clientSecret: TEST_ENV.DISCORD_CLIENT_SECRET,
        onRefusal: (call) => errors.addRefusal(call, activity?.label),
        onComponents: (message) => activity?.componentsShown(message),
        onGap
    });
    const { privilegedIntents } = project;
    const launch = async (): Promise<BotRun> => {
        const bot = toBot(await project.load());
        prepare(bot, project, discord, errors);
        activity = new Activity(requestScope, discord, busyLimitMs);
        const onLateWork = (error: Error): void => errors.addThrown(error);
        const connection = await connect(bot, { discord, activity, signer, privilegedIntents, onGap, onLateWork });
        const url = new URL(bot.config.server?.url ?? FALLBACK_URL);
        return { bot, url, connection, activity };
    };
    return new TestSession({ discord, errors, launch, run: await launch() });
}

function prepare(bot: AnyBot, { logs }: BotProject, discord: Discord, errors: BotErrors): void {
    const { logger } = bot.config;
    // some crashes are only in the logs, like one in a plugin's fetch()
    const loggedErrors: ILogSink<'capture'> = {
        kind: 'capture',
        onLog: ({ level, args = [] }) => {
            if (level !== 'error') return;
            for (const value of args) if (Error.isError(value)) errors.addThrown(value);
        }
    };
    const testLogger: LoggerConfig = {
        ...logger,
        file: false,
        ...(!logs && { console: false }),
        sinks: [...(logger?.sinks ?? []), loggedErrors]
    };
    Object.assign(bot.config, {
        server: { ...bot.config.server, port: false },
        // Vitest reports these itself
        errors: { ...bot.config.errors, catchProcessErrors: false },
        logger: testLogger
    });
    // needed on Workers because ConfigSetup logs before the bot configures its logger
    Logger.configure(testLogger);
    bot.rest.options.makeRequest = callDiscord; // undici's requests would time out in a long discord.advance()
    bot.bus.on('unknownException', ({ error }) => errors.addThrown(error));
    bot.bus.on('unhandledInteractionError', ({ error }) => errors.addThrown(error));
    bot.bus.on('unhandledEventError', ({ error }) => errors.addThrown(error));
    // seedcord only emits this for a notice with `report` on, like a Fault
    bot.bus.on('handledException', ({ denial }) => errors.addThrown(denial));
    const hasOwnFallback = bot.config.bot.interactions?.unhandled !== undefined;
    bot.bus.on('interactionDispatching', ({ fallback, routeId, kind, interactionId }) => {
        // nothing answers an unhandled autocomplete because seedcord never sends one to the bot's own fallback
        if (!fallback || (hasOwnFallback && kind !== 'autocomplete')) return;
        const customId = discord.interactions.customIdOf(interactionId);
        errors.addThrown(
            new SeedcordError(SeedcordErrorCode.TestingHandlerMissing, [
                customId === undefined ? { routeId } : { kind: lowerCase(kind), customId }
            ])
        );
    });
}

async function connect(bot: AnyBot, { privilegedIntents, ...parts }: ConnectionParts): Promise<Connection> {
    if (bot[HostAugmentTarget] === '@seedcord/http') {
        parts.discord.world.intents.set(...privilegedIntents.map((name) => GatewayIntentBits[name]));
        return new HttpConnection({ bot, ...parts });
    }
    // discord.js doesn't load in workerd
    const { GatewayConnection } = await import('#src/connect/GatewayConnection');
    return new GatewayConnection({ bot, ...parts });
}

function toBot(loaded: unknown): AnyBot {
    if (typeof loaded === 'object' && loaded !== null && HostAugmentTarget in loaded) {
        // justified: only a seedcord instance has this symbol
        return loaded as AnyBot;
    }
    throw setupProblem(`Your bot file doesn't have a ${paint.bold('Seedcord')} instance as its default export.`);
}
