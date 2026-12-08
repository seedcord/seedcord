import { HttpStatus } from '@seedcord/utils/internal/http';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export function answerHealth(request: Request, path: string, ready: boolean): Response | undefined {
    if (request.method !== 'GET' || new URL(request.url).pathname !== path) return undefined;
    if (!ready) return new Response(null, { status: HttpStatus.ServiceUnavailable });
    return new Response(JSON.stringify({ status: 'ok', timestamp: Date.now() }), {
        status: HttpStatus.Ok,
        headers: JSON_HEADERS
    });
}
