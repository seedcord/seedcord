import type { Method } from '#src/discord/ApiRequest';
import type { Routes } from 'discord-api-types/v10';

type FirstPart<Path> = Path extends `/${infer Part}/${string}` ? Part : Path extends `/${infer Part}` ? Part : never;
type KnownPart = FirstPart<ReturnType<(typeof Routes)[keyof typeof Routes]>>;

/** The path of a Discord route. TypeScript rejects one that doesn't start like Discord's own, like `/guild/:id`. */
export type RoutePath = `/${KnownPart}` | `/${KnownPart}/${string}`;

/** A request to one of the test's own routes. */
export interface RouteCall {
    readonly method: Method;
    readonly path: string;
    /** The values of the `:name` parts in your path. */
    readonly params: Readonly<Record<string, string>>;
    readonly query: URLSearchParams;
    readonly body: unknown;
    /** The files that the bot uploads with the request. */
    readonly files: readonly File[];
    /** The text for the audit log. */
    readonly reason: string | null;
    /** Sends the request on to the fake Discord and returns its answer. */
    readonly next: () => Promise<Response>;
}
