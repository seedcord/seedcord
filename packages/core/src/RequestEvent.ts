/**
 * What a plugin's `aroundRequest` hook receives. A hook can't read the request body because the plugin or
 * the interactions engine that answers the request reads it.
 */
export interface RequestEvent {
    readonly request: Pick<Request, 'method' | 'url' | 'headers'>;
    /**
     * `'interaction'` or `'webhookEvent'` when a POST has Discord's signature headers and a JSON body shaped like
     * one of those. Any other request gets `undefined`. A forged request can carry either value because seedcord
     * checks the signature after the hook starts.
     */
    readonly discord: 'interaction' | 'webhookEvent' | undefined;
}

/**
 * What `next()` resolves with in an `aroundRequest` hook. A hook can't read the response body because the
 * web server sends it to the client.
 */
export type RequestResponse = Pick<Response, 'status' | 'headers'>;
