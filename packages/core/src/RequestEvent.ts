/**
 * What a plugin's `aroundRequest` hook receives. A hook can't read the request body because the plugin or
 * the interactions engine that answers the request reads it.
 */
export interface RequestEvent {
    readonly request: Pick<Request, 'method' | 'url' | 'headers'>;
    /**
     * `'interaction'` or `'webhookEvent'` when the request has Discord's signature headers. Any other request
     * gets `undefined`. seedcord checks the signature after the hook starts.
     */
    readonly discord: 'interaction' | 'webhookEvent' | undefined;
}

/**
 * What `next()` resolves with in an `aroundRequest` hook. A hook can't read the response body because the
 * web server sends it to the client.
 */
export type RequestResponse = Pick<Response, 'status' | 'headers'>;
