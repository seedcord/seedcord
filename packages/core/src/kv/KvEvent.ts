/** What a plugin's `aroundKv` hook receives for one call to the kv driver. */
export interface KvEvent {
    /** The kind of driver call. A hook never gets `'list'` because `entries()` doesn't run it. */
    readonly operation: 'read' | 'write' | 'delete';
    /**
     * Who owns the records, then the collection's name. `core.kv` gives `['app', 'profile']`, a plugin's
     * `this.kv` gives `['plugins', 'tasks', 'job']`, and seedcord's rate limits give `['seedcord', 'rate-limit']`.
     * It never holds an id.
     */
    readonly collection: readonly ['app' | 'seedcord', string] | readonly ['plugins', string, string];
    /** The key that the driver gets, like `app:profile:1234`. It can hold a user id. */
    readonly key: string;
}
