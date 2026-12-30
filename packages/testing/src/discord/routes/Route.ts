import type { ApiRequest, Method } from '#src/discord/ApiRequest';

// undefined answers with 204
type RouteHandler = (request: ApiRequest) => unknown;

export interface Route {
    readonly method: Method;
    readonly pattern: URLPattern;
    readonly handle: RouteHandler;
}

export function route(method: Method, pathname: string, handle: RouteHandler): Route {
    return { method, pattern: new URLPattern({ pathname }), handle };
}

// answers with 201
export class Created {
    constructor(public readonly body: object) {}
}
