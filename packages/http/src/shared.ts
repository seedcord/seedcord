import 'reflect-metadata';
import './subscriptions';
import './transportCore';

// both entries export this module, each with its own Seedcord beside it

export type { EngineContext } from '#interfaces/EngineContext';

export { Plugin } from './Plugin';
export type { HttpPluginOptions, PluginLifecycleSpec, PluginOptions } from './Plugin';

export type { Core } from '#interfaces/Core';
export type { HttpConfig, HttpEdgeConfig, HttpServerConfig } from '#interfaces/Config';

export type { SlashOptions } from '#inputs/SlashOptions';

export { ModalFields } from '#inputs/ModalFields';
export type { SelectedMentionables } from '#inputs/ModalFields';

export { Emojis } from '#src/emojis/EmojiInjector';
export type { InjectedEmojiMap } from '#src/emojis/EmojiInjector';

export * from '@seedcord/core';
export {
    FolderExports,
    type AttachedPlugin,
    type DispatchEvent,
    type Generated,
    type KvEvent,
    type PluginTypes,
    type RequestEvent,
    type RequestResponse,
    type RestEvent,
    type RestResponse,
    type WorkAttributes,
    type WorkEvent
} from '@seedcord/core/plugin';
export * from '@seedcord/errors';
export * from '@seedcord/event-emitter';
export * from '@seedcord/logger';
export type * from '@seedcord/types';
export * from '@seedcord/utils';

export * from './handlers';

export { ReplySender } from '#reply/ReplySender';
export type { InteractionRef, SentMessage } from '#reply/ReplySender';

// same shadowing reason, these bind the transport Core into the two subscriber bases
export { Subscriber, WebhookLog } from '#subscribers/index';

export * from '#src/pagination/index';

export type { WebhookEventGateContext, InteractionGateContext } from '#src/gates/Gate';
export { RegisterEvent } from '#src/decorators/RegisterEvent';
export { RegisterEventMiddleware } from '#src/decorators/RegisterEventMiddleware';

export { version } from './version';
