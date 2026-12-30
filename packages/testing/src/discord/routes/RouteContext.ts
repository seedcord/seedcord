import { PermissionFlagsBits } from 'discord-api-types/v10';

import { hasAll } from '#src/discord/permissions';
import { Refusal } from '#src/discord/Refusal';
import { requireOpenThread } from '#src/discord/threadRules';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { Interactions } from '#src/discord/Interactions';
import type { Logins } from '#src/discord/Logins';
import type { Messages } from '#src/discord/Messages';
import type { PermissionName } from '#src/discord/permissions';
import type { Reactions } from '#src/discord/Reactions';
import type { ChannelState, GuildState, MemberState, MessageState, WebhookState } from '#src/discord/state';
import type { ThreadMembers } from '#src/discord/ThreadMembers';
import type { ThreadAction } from '#src/discord/threadRules';
import type { Threads } from '#src/discord/Threads';
import type { World } from '#src/discord/World';
import type { Route } from './Route';

export type Feature = (context: RouteContext) => Route[];

interface ContextOptions {
    readonly publicKey: string;
    readonly clientSecret: string;
    readonly logins: Logins;
    readonly world: World;
    readonly messages: Messages;
    readonly reactions: Reactions;
    readonly interactions: Interactions;
    readonly threads: Threads;
    readonly threadMembers: ThreadMembers;
}

export class RouteContext {
    public readonly publicKey: string;
    public readonly clientSecret: string;
    public readonly logins: Logins;
    public readonly world: World;
    public readonly messages: Messages;
    public readonly reactions: Reactions;
    public readonly interactions: Interactions;
    public readonly threads: Threads;
    public readonly threadMembers: ThreadMembers;

    constructor(options: ContextOptions) {
        this.publicKey = options.publicKey;
        this.clientSecret = options.clientSecret;
        this.logins = options.logins;
        this.world = options.world;
        this.messages = options.messages;
        this.reactions = options.reactions;
        this.interactions = options.interactions;
        this.threads = options.threads;
        this.threadMembers = options.threadMembers;
    }

    public guild(request: ApiRequest, ...permissions: PermissionName[]): GuildState {
        const guild = this.world.guild(request.param('guild'));
        this.world.caller.requireInGuild(guild, ...permissions);
        return guild;
    }

    // for the lists that Discord also shows to someone with ViewAuditLog
    public auditedGuild(request: ApiRequest, permission: PermissionName): GuildState {
        const guild = this.guild(request);
        const canAudit = hasAll(this.world.caller.permissions(guild), PermissionFlagsBits.ViewAuditLog);
        return canAudit ? guild : this.guild(request, permission);
    }

    public member(request: ApiRequest): MemberState {
        return this.world.member(this.guild(request), request.param('user'));
    }

    public channel(request: ApiRequest, ...permissions: PermissionName[]): ChannelState {
        const channel = this.world.channel(request.param('channel'));
        this.world.caller.requireInChannel(channel, ...permissions);
        return channel;
    }

    // Discord answers with an empty list when the bot can't read the history
    public history(request: ApiRequest): MessageState[] {
        const channel = this.channel(request);
        const missing = this.world.missingIn(channel, this.world.caller.user.id, ['ReadMessageHistory']);
        return missing.length > 0 ? [] : this.world.messagesIn(channel);
    }

    public message(request: ApiRequest, ...permissions: PermissionName[]): MessageState {
        const channel = this.channel(request, 'ReadMessageHistory', ...permissions);
        return this.world.message(channel, request.param('message'));
    }

    public messageTo(action: ThreadAction, request: ApiRequest, ...permissions: PermissionName[]): MessageState {
        const message = this.message(request, ...permissions);
        requireOpenThread(this.world, this.world.channel(message.data.channel_id), action);
        return message;
    }

    public webhook(request: ApiRequest): WebhookState {
        const id = request.param('webhook');
        const token = request.param('token');
        const webhook = this.world.webhooks.get(id);
        if (!webhook && id !== this.world.applicationId) throw Refusal.unknown('webhook');
        if (!webhook || (token !== '' && token !== webhook.token)) throw Refusal.invalidWebhookToken();
        return webhook;
    }
}
