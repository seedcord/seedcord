import 'reflect-metadata';

// Errors.ts registers the two notices thrown by a failed decode
import '#customId/Errors';

export type { API } from '@discordjs/core/http-only';
export type { REST } from '@discordjs/rest';

export type { MessageContextMenuRegistry, UserContextMenuRegistry } from '#registries/ContextMenuRegistry';
export type { SlashRegistry } from '#registries/SlashRegistry';

export { Commands, ContextMenus } from '#src/commands/CommandInjector';
export type {
    CommandInfo,
    ContextMenuInfo,
    InjectedCommandMap,
    InjectedContextMenuMap
} from '#src/commands/CommandInjector';

export { RegisterCommand } from '#decorators/Command';
export type { GuildTarget } from '#decorators/Command';
export {
    AutocompleteRoute,
    ButtonRoute,
    ChannelMenuRoute,
    MentionableMenuRoute,
    MessageContextMenuRoute,
    UserContextMenuRoute,
    ModalRoute,
    RoleMenuRoute,
    SlashRoute,
    StringMenuRoute,
    UserMenuRoute
} from '#decorators/routes';

export { InteractionKind } from '#src/metadataKeys';
export type { MiddlewareKind } from '#src/metadataKeys';

export { WebhookEvents } from '#src/receiver/WebhookEvents';
export type { WebhookEventName, WebhookEventPayloads } from '#src/receiver/WebhookEvents';

export { RegisterInteractionMiddleware } from '#decorators/middleware';
export type { InteractionMiddlewareOptions } from '#decorators/middleware';

export type { DispatchContext } from '#src/dispatch/DispatchContext';
export type { DispatchEvent } from '#src/dispatch/DispatchEvent';
export type { DispatchOrigin } from '#src/dispatch/DispatchOrigin';
export type { DispatchResult, EventDispatchResult, HandlerOutcome, HandlerResult } from '#src/dispatch/dispatchResult';

export type { BaseReplySender, ModalLike } from '#reply/BaseReplySender';

export type { CoreBase } from '#interfaces/CoreBase';

export { ShutdownPhase, StartupPhase } from '#src/lifecycle/phases';
export { waitUntil } from '#src/requestScope';

export { defineEffectGate, defineGate } from '#gates/Gate';
export type {
    AppPermissionsContext,
    EffectGate,
    Gate,
    GateContextBase,
    GuildPermissionsContext,
    RequiredOf
} from '#gates/Gate';
export type { WebhookEventGateContextBase } from '#gates/WebhookEventGateContextBase';
export { and, or } from '#gates/combinators';
export { Gated } from '#gates/Gated';
export { DmOnly, GuildOnly, OwnerOnly } from '#gates/catalog/access';
export { Cooldown, type CooldownOptions } from '#gates/catalog/Cooldown';
export { RequireBotPermissions, RequirePermissions, RequireRole } from '#gates/catalog/permissions';
export type {
    PermissionScope,
    RequireBotPermissionsOptions,
    RequirePermissionsOptions,
    RequireRoleOptions
} from '#gates/catalog/permissions';
export type { GateNoticeOptions } from '#gates/catalog/options';

export { assertPermissions } from '#src/permissions/assert';
export type { PermissionAssertion, PermissionNoticeConstructor } from '#src/permissions/assert';
export { mergeRoles } from '#src/permissions/mergeRoles';

export { BuilderComponent, RowComponent } from '#components/Component';
export { type RowType, type BuilderType } from '#components/builderTypes';

export { Notice, type NoticeConstructor } from '#stops/Notice';
export { Fault } from '#stops/Fault';
export { Silence } from '#stops/Silence';

export { CustomId, decodeFor, prefixOf, setCustomIdErrors } from '@seedcord/custom-id';
export type {
    AnyCustomId,
    CustomIdField,
    CustomIdShape,
    DecodedParams,
    DecodedRoute,
    FieldOptions
} from '@seedcord/custom-id';

export { ResolvedEmoji } from '#src/miscellaneous/ResolvedEmoji';

export type { AutocompleteOptions } from '#inputs/AutocompleteOptions';

export { paginate } from '#pagination/paginate';
export { type PageView } from '#pagination/PageView';
export type { PaginatorBase, PaginatorConfig } from '#pagination/PaginatorBase';
export type { ArraySourceBase, CursorSourceBase, PageSourceBase } from '#pagination/sources';
export type { ControlCosmetics, ControlKey, PaginatorControls } from '#pagination/Controls';
export type { ItemRender, PageRender } from '#pagination/render';

export { D1Driver } from '#src/kv/D1Driver';
export { KeyvDriver } from '#src/kv/KeyvDriver';
export type { Kv, Storable } from '#src/kv/Kv';
export type { KvCollection, Stored } from '#src/kv/KvCollection';
export { MemoryDriver } from '#src/kv/MemoryDriver';
export { UnstorageDriver } from '#src/kv/UnstorageDriver';
export { buildKey } from '#src/rateLimiter/buildKey';

export { Bus, Subscribe, Subscriber, WebhookLog, WebhookUrl } from '#subscribers/index';
export type {
    AttemptedWrite,
    DispatchOutcome,
    FaultSource,
    ResponseAttempt,
    ResponseFailed,
    ResponseOutcome,
    ResponseSent,
    SubscribeOptions,
    Subscriptions,
    SubscriptionData,
    SubscriptionKey,
    WebhookFile,
    WebhookReport
} from '#subscribers/index';

/** Package version */
export const version = process.env.PACKAGE_VERSION ?? '0.0.0';
