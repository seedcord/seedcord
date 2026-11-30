import {
    MessageContextMenuHandler as CoreMessageContextMenuHandler,
    UserContextMenuHandler as CoreUserContextMenuHandler
} from '@seedcord/core/handlers';
import { HandlerTransport } from '@seedcord/core/internal';

import type { HttpLens } from '#handlers/HttpLens';
import type { NamesFor } from '@seedcord/core/internal';
import type { ApplicationCommandType } from 'discord-api-types/v10';

/**
 * Base class for a user context-menu command handler on the HTTP transport (right-click a user).
 *
 * Pass the command name(s) as the generic, the same as `@UserContextMenuRoute`. Read the right-clicked user
 * from `this.target` and that same user's guild member from `this.targetMember`.
 *
 * @typeParam Names - One or more command names from the generated user registry.
 */
export abstract class UserContextMenuHandler<
    Names extends NamesFor<ApplicationCommandType.User>
> extends CoreUserContextMenuHandler<Names, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}

/**
 * Base class for a message context-menu command handler on the HTTP transport (right-click a message).
 *
 * Pass the command name(s) as the generic, the same as `@MessageContextMenuRoute`. Read the right-clicked
 * message from `this.target`.
 *
 * @typeParam Names - One or more command names from the generated message registry.
 */
export abstract class MessageContextMenuHandler<
    Names extends NamesFor<ApplicationCommandType.Message>
> extends CoreMessageContextMenuHandler<Names, HttpLens> {
    /** @internal */
    public static override readonly [HandlerTransport] = 'http';
}
