import { BaseHandler as CoreBaseHandler } from '@seedcord/core/handlers';

import type { Core } from '#src/interfaces';
import type { ValidEventTypes } from './interactionTypes';

/**
 * The class every gateway handler and middleware extends. It types `this.core` as the gateway
 * {@link Core}. Don't extend it yourself. seedcord only loads the handler and middleware classes.
 */
export abstract class BaseHandler<ValidEvent extends ValidEventTypes> extends CoreBaseHandler<ValidEvent, Core> {}
