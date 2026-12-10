import type { InternalRequest, ResponseLike } from '@discordjs/rest';

/** What a plugin's `aroundRest` hook receives for one Discord REST call. */
export interface RestEvent {
    /** Uppercase, like `'POST'`. */
    readonly method: InternalRequest['method'];
    /**
     * discord.js's template of the route, like `/channels/:id/messages`. It replaces ids, webhook and
     * interaction tokens, and reaction emoji. A hook can export it without leaking a token.
     */
    readonly route: string;
    /** The call's query string. A value can hold what a user typed, like the text of a member search. */
    readonly query: URLSearchParams | undefined;
}

/**
 * What `next()` resolves with in an `aroundRest` hook. A hook can't read the body because the code that
 * made the call reads it.
 */
export type RestResponse = Pick<ResponseLike, 'status' | 'headers'>;
