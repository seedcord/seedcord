import type { HttpLens } from './HttpLens';
import type { Repliables } from './interactionTypes';
import type { RepliableHandler as CoreRepliableHandler } from '@seedcord/core/handlers';

/**
 * Any repliable http handler, the type that `Paginator` takes.
 *
 * @typeParam Event - The repliable interaction type the handler processes
 */
export type RepliableHandler<Event extends Repliables> = CoreRepliableHandler<HttpLens, Event>;
