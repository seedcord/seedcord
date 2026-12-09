/** What a plugin passes to `this.around()` to describe its work, like a task's key. */
export type WorkAttributes = Readonly<Record<string, string | number | boolean>>;

/** What a plugin's `aroundWork` hook receives for one call to another plugin's `this.around()`. */
export interface WorkEvent {
    /** The attach key of the plugin that called `this.around()`, like `tasks`. */
    readonly plugin: string;
    /** The first argument to `this.around()`, like `task`. A tracing plugin can use it as the span name. */
    readonly name: string;
    readonly attributes: WorkAttributes;
}
