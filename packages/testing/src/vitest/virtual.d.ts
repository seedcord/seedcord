// src/vitest/seedcord.ts generates this module
declare module 'virtual:seedcord-testing/project' {
    import type { PrivilegedIntent } from '#src/session/BotProject';

    /** The values in the bot's `.env.test`. */
    export const testEnv: Readonly<Record<string, string>>;
    /** `process.env` on Node, and the Worker's bindings in workerd. */
    export const platformEnv: Record<string, unknown>;
    export const logs: boolean;
    export const privilegedIntents: readonly PrivilegedIntent[];
    export function load(): Promise<unknown>;
}
