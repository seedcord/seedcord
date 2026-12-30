import 'reflect-metadata';
// has to run before logger-bootstrap reads the environment
import './env-bootstrap';
import './logger-bootstrap';
import './subscriptions';
import './transportCore';

export * from '#bDecorators/index';

export * from '#bot/gates';

export * from '#bot/injectors/index';

export * from '#bUtilities/index';

export { getConfirmation } from '#bot/confirm';
export type { ConfirmOptions, DefaultConfirmOptions } from '#bot/confirm';

export type * from '#interfaces/index';

export * from '#handlers/index';

export { ReplySender } from '#bot/ReplySender';
export type { SentMessage } from '#bot/ReplySender';

export * from '#pagination/index';

export type * from '#inputs/index';

// these bind the transport Core into the two subscriber bases, shadowing core's unbound pair
export { Subscriber, WebhookLog } from '#subscribers/index';

export { Plugin } from './Plugin';
export type { GatewayPluginOptions, PluginLifecycleSpec, PluginOptions } from './Plugin';

export * from './Seedcord';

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
export type { EventMiddlewareOptions, EventSpec, RegisterEventOptions } from '@seedcord/core/handlers';
export * from '@seedcord/errors';
export * from '@seedcord/event-emitter';
export * from '@seedcord/logger';
export { WinstonConsoleSink, WinstonFileSink } from '@seedcord/logger/node';
export type * from '@seedcord/types';
export * from '@seedcord/utils';

export { version } from './version';
