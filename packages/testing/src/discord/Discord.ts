import { paint } from '@seedcord/errors';
import { asError } from '@seedcord/utils/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

import { nextTurn } from '#src/nextTurn';
import { setupProblem } from '#src/setupProblem';

import { ApiRequest, decodeAt } from './ApiRequest';
import { hasUsable } from './components';
import { Interactions } from './Interactions';
import { Logins } from './Logins';
import { Messages } from './Messages';
import { namedPath } from './namedPath';
import { Reactions } from './Reactions';
import { Refusal } from './Refusal';
import { applicationRoutes } from './routes/applicationRoutes';
import { banRoutes } from './routes/banRoutes';
import { channelRoutes } from './routes/channelRoutes';
import { commandRoutes } from './routes/commandRoutes';
import { emojiRoutes } from './routes/emojiRoutes';
import { guildRoutes } from './routes/guildRoutes';
import { inviteRoutes } from './routes/inviteRoutes';
import { loginRoutes } from './routes/loginRoutes';
import { memberRoutes } from './routes/memberRoutes';
import { messageRoutes } from './routes/messageRoutes';
import { pinRoutes } from './routes/pinRoutes';
import { positionRoutes } from './routes/positionRoutes';
import { reactionRoutes } from './routes/reactionRoutes';
import { roleRoutes } from './routes/roleRoutes';
import { Created, route } from './routes/Route';
import { RouteContext } from './routes/RouteContext';
import { threadListRoutes } from './routes/threadListRoutes';
import { threadMemberRoutes } from './routes/threadMemberRoutes';
import { threadRoutes } from './routes/threadRoutes';
import { userRoutes } from './routes/userRoutes';
import { webhookMessageRoutes } from './routes/webhookMessageRoutes';
import { webhookRoutes } from './routes/webhookRoutes';
import { isDocumented } from './spec/isDocumented';
import { ThreadMembers } from './ThreadMembers';
import { Threads } from './Threads';
import { World } from './World';

import type { FetchInit, Method } from './ApiRequest';
import type { Route } from './routes/Route';
import type { Feature } from './routes/RouteContext';
import type { MessageState } from './state';
import type { APIUser } from 'discord-api-types/v10';

export interface RefusedCall {
    readonly method: Method;
    readonly path: string;
    readonly refusal: Refusal;
}

export interface UserCall {
    readonly method: Method;
    readonly path: string;
    readonly body?: object;
    readonly files?: readonly File[];
}

interface DiscordOptions {
    readonly applicationId: string;
    readonly publicKey: string;
    readonly clientSecret: string;
    onRefusal(call: RefusedCall): void;
    onComponents(message: MessageState): void;
    // the bot called something that this fake can't answer
    onGap(error: Error): void;
}

const FEATURES: readonly Feature[] = [
    applicationRoutes,
    commandRoutes,
    userRoutes,
    loginRoutes,
    guildRoutes,
    channelRoutes,
    // /messages/pins also matches the /messages/:message in messageRoutes
    pinRoutes,
    messageRoutes,
    reactionRoutes,
    threadRoutes,
    threadListRoutes,
    threadMemberRoutes,
    memberRoutes,
    roleRoutes,
    positionRoutes,
    banRoutes,
    webhookRoutes,
    webhookMessageRoutes,
    emojiRoutes,
    inviteRoutes
];

// old webhook urls still use discordapp.com
const HOST = /(?:^|\.)discord(?:app)?\.com$|\.discordapp\.net$/;
const CDN_HOST = /^cdn\.|\.net$/;
const ONE_PIXEL_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
);

export class Discord {
    public readonly world: World;
    public readonly messages: Messages;
    public readonly interactions: Interactions;
    private readonly routes: readonly Route[];
    private testRoutes: readonly Route[] = [];
    // some bots call routes that Discord doesn't document. addRoute() takes a route out of here once the bot calls it
    private readonly unusedTypos = new Set<string>();
    private readonly open = new Set<ApiRequest>();

    constructor(private readonly options: DiscordOptions) {
        this.world = new World(options.applicationId);
        const threadMembers = new ThreadMembers(this.world);
        this.messages = new Messages(this.world, threadMembers, (message) => options.onComponents(message));
        this.interactions = new Interactions(this.world, this.messages);
        const { world, messages, interactions } = this;
        const context = new RouteContext({
            publicKey: options.publicKey,
            clientSecret: options.clientSecret,
            logins: new Logins(world),
            world,
            messages,
            reactions: new Reactions(world),
            interactions,
            threads: new Threads(world, messages, threadMembers),
            threadMembers
        });
        this.routes = FEATURES.flatMap((routesOf) => routesOf(context)).map(readsWholeQuery);
    }

    public get busy(): boolean {
        return this.open.size > 0;
    }

    public get awaitsAnswer(): boolean {
        return this.interactions.awaitsAnswer;
    }

    public isUsable({ data }: MessageState): boolean {
        return this.world.messages.has(data.id) && hasUsable(data.components ?? []);
    }

    public static serves(url: string): boolean {
        return HOST.test(new URL(url).hostname);
    }

    public addRoute(
        method: Method,
        path: string,
        handle: (request: ApiRequest, next: () => Promise<Response>) => unknown
    ): void {
        if (path.includes('?')) {
            throw setupProblem(
                `discord.route() matches a path without its query. Leave out the ? and what follows it in ${paint.sky(path)}, and read it from query in your function.`
            );
        }
        const others = [...this.testRoutes, ...this.routes];
        // Routes.channel(':id') from discord-api-types encodes the colon
        const pathname = decodeAt(path).replaceAll('/%3A', '/:');
        const label = `${method} ${pathname}`;
        if (!isDocumented(method, pathname)) this.unusedTypos.add(label);
        const added = route(method, pathname, async (request) => {
            this.unusedTypos.delete(label);
            // discord.advance() waits for open requests. don't count this one because the test's function can sleep
            // until advance() moves the clock
            this.open.delete(request);
            const next = async (): Promise<Response> => toResponse(await find(others, request).handle(request));
            const answer = await handle(request, next);
            if (answer === undefined) {
                throw setupProblem(
                    `The test's route for ${paint.sky(label)} didn't return an answer. Return ${paint.bold('next()')} to let the fake Discord answer, the body as an object, or ${paint.bold('new Response(null, { status: 204 })')} for an empty answer.`
                );
            }
            if (isMeantToFail(answer)) {
                throw setupProblem(
                    `The test's route for ${paint.sky(label)} returned an error's status or code as the body, and the bot would get it as a normal answer. To fail the request, return ${paint.bold('new Response(null, { status: 500 })')}, or ${paint.bold('Response.json(body, { status: 403 })')} for an error with a body.`
                );
            }
            // a status text can't have an emoji in it. the pattern's path has them encoded
            return withStatusText(answer, `${method} ${added.pattern.pathname}`);
        });
        this.testRoutes = [added, ...this.testRoutes];
    }

    public throwTypos(): void {
        const [typo] = this.unusedTypos;
        if (typo === undefined) return;
        throw setupProblem(
            `The test adds a route for ${paint.sky(typo)}. The bot never called it, and Discord's docs don't have it. Check the method and the path. An id in the path looks like ${paint.bold(':guild')}.`
        );
    }

    public fetch(url: string, init: FetchInit = {}): Promise<Response> {
        return this.fetchAs(this.world.bot, url, init);
    }

    public async fetchAs(user: APIUser, url: string, init: FetchInit): Promise<Response> {
        const request = new ApiRequest(url, init);
        return this.whileOpen(request, async () => {
            // a real request takes longer. without this wait, the bot could delete a message before alice.send()
            // returns it
            await nextTurn();
            const address = new URL(url);
            if (CDN_HOST.test(address.hostname)) return this.download(address);
            return this.answer(user, request);
        });
    }

    // what someone does in Discord's app. throws a Refusal if Discord wouldn't accept it
    public async act(user: APIUser, { method, path, body = {}, files = [] }: UserCall): Promise<unknown> {
        const form = new FormData();
        form.set('payload_json', JSON.stringify(body));
        for (const [index, file] of files.entries()) form.set(`files[${String(index)}]`, file);
        const request = new ApiRequest(`https://discord.com${path}`, { method, body: form });
        const result = await this.whileOpen(request, () => this.handle(user, request));
        return result instanceof Created ? result.body : result;
    }

    public async openLogin(user: APIUser, url: string): Promise<Response> {
        // the test's routes come first because someone can also cancel here
        const routes = [...this.testRoutes, ...this.routes];
        const request = new ApiRequest(url, {});
        return toResponse(await this.whileOpen(request, () => this.handle(user, request, routes)));
    }

    private async whileOpen<Result>(request: ApiRequest, work: () => Promise<Result>): Promise<Result> {
        this.open.add(request);
        try {
            return await work();
        } finally {
            this.open.delete(request);
        }
    }

    // a test adds a route to change what the bot gets. alice.send() still has to work when that route fails
    private routesFor(user: APIUser): readonly Route[] {
        return this.isBot(user) ? [...this.testRoutes, ...this.routes] : [...this.routes, ...this.testRoutes];
    }

    private async handle(user: APIUser, request: ApiRequest, routes = this.routesFor(user)): Promise<unknown> {
        await this.messages.uploads.read(request.files.map(({ file }) => file));
        // set for each request because the bot's handlers can run inside a person's request
        return this.world.caller.run(user, () => find(routes, request).handle(request));
    }

    private async answer(user: APIUser, request: ApiRequest): Promise<Response> {
        const isBot = this.isBot(user);
        try {
            return toResponse(await this.handle(user, request));
        } catch (caught) {
            if (caught instanceof Refusal) {
                // the hint is in the message because a failed test only prints that
                const { status } = caught;
                if (!isBot) return Response.json({ ...caught.toJSON(), message: caught.explained }, { status });
                const { method, path } = request;
                this.options.onRefusal({ method, path: namedPath(this.world, path), refusal: caught });
                return Response.json(caught, { status });
            }
            const error = asError(caught);
            if (isBot) this.options.onGap(error);
            // @discordjs/rest would retry a 500
            return Response.json({ code: 0, message: error.message }, { status: HttpStatus.BadRequest });
        }
    }

    private isBot({ id }: APIUser): boolean {
        return id === this.world.bot.id;
    }

    private download(url: URL): Response {
        const upload = this.messages.uploads.at(url);
        if (upload) {
            const { file, type = 'application/octet-stream' } = upload;
            return new Response(file, { headers: { 'content-type': type } });
        }
        if (url.pathname.includes('attachments/')) return new Response(null, { status: HttpStatus.NotFound });
        // an avatar, an icon, or an emoji
        return new Response(ONE_PIXEL_PNG, { headers: { 'content-type': 'image/png' } });
    }
}

// false for a scheduled event because its status is below 400, and for an invite because its code is text
function isMeantToFail(answer: unknown): boolean {
    if (typeof answer === 'number') return true;
    if (typeof answer !== 'object' || answer === null || answer instanceof Response) return false;
    if ('status' in answer && typeof answer.status === 'number') return answer.status >= HttpStatus.BadRequest;
    return 'code' in answer && typeof answer.code === 'number' && 'message' in answer;
}

// @discordjs/rest throws an error with the status text as its message, and a new Response() has an empty one
function withStatusText(answer: unknown, route: string): unknown {
    if (!(answer instanceof Response) || answer.status < HttpStatus.BadRequest || answer.statusText) return answer;
    const { body, headers, status } = answer;
    const statusText = `${String(status)} from the test's discord.route() for ${route}`;
    return new Response(body, { headers, status, statusText });
}

function toResponse(result: unknown): Response {
    if (result instanceof Response) return result;
    if (result === undefined) return new Response(null, { status: HttpStatus.NoContent });
    if (result instanceof Created) return Response.json(result.body, { status: HttpStatus.Created });
    return Response.json(result);
}

// otherwise the bot would get the wrong answer for a filter that the fake doesn't have
function readsWholeQuery({ handle, ...others }: Route): Route {
    return {
        ...others,
        handle: async (request) => {
            const answer = await handle(request);
            request.rejectUnsupported(request.unreadParams);
            return answer;
        }
    };
}

function find(routes: readonly Route[], request: ApiRequest): Route {
    const found = routes.find(({ method, pattern }) => method === request.method && request.matches(pattern));
    if (!found) throw request.unanswerable();
    return found;
}
