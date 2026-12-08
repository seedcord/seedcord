import { HttpStatus } from '@seedcord/utils/internal/http';
import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';

/** A DiscordAPIError carrying a harmless reply-token code, for the boundary swallow tests. */
export function harmlessError(): DiscordAPIError {
    return new DiscordAPIError(
        { code: RESTJSONErrorCodes.UnknownInteraction, message: 'Unknown interaction' },
        RESTJSONErrorCodes.UnknownInteraction,
        HttpStatus.NotFound,
        'POST',
        'https://discord.com/api/interactions/x/y/callback',
        { body: undefined, files: [] }
    );
}
