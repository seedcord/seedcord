import type { GatewayLens } from './GatewayLens';
import type { Repliables } from './interactionTypes';
import type { RepliableHandler as CoreRepliableHandler } from '@seedcord/core/handlers';

/**
 * Any repliable gateway handler, the type that `getConfirmation` and `Paginator` take.
 *
 * @typeParam Event - The repliable interaction type the handler processes
 */
export type RepliableHandler<Event extends Repliables> = CoreRepliableHandler<GatewayLens, Event>;
