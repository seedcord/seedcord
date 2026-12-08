import { HttpStatus } from '@seedcord/utils/internal/http';

const CF_API = 'https://api.cloudflare.com/client/v4';

interface HttpResponse {
    ok: boolean;
    status: number;
    json: () => Promise<unknown>;
}

export type HttpFetch = (
    url: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string }
) => Promise<HttpResponse>;

// cf v4 puts the payload under result, beside success and errors
interface Envelope {
    success?: boolean;
    result?: unknown;
    errors?: unknown[];
}

export class CloudflareApi {
    constructor(
        private readonly token: string,
        private readonly http: HttpFetch = fetch
    ) {}

    async post(label: string, path: string, body: unknown): Promise<unknown> {
        const response = await this.http(`${CF_API}${path}`, {
            method: 'POST',
            headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
            body: JSON.stringify(body)
        });

        const payload = (await response.json()) as Envelope;
        if (!response.ok || payload.success !== true || payload.result === undefined) {
            this.fail(label, response, payload);
        }
        return payload.result;
    }

    // cloudflare answers 404 when an earlier run already deleted it
    async delete(label: string, path: string): Promise<void> {
        const response = await this.http(`${CF_API}${path}`, {
            method: 'DELETE',
            headers: { authorization: `Bearer ${this.token}` }
        });
        if (response.status === HttpStatus.NotFound) return;

        const payload = (await response.json()) as Envelope;
        if (!response.ok || payload.success !== true) this.fail(label, response, payload);
    }

    private fail(label: string, response: HttpResponse, payload: Envelope): never {
        throw new Error(`Cloudflare ${label} failed (HTTP ${response.status}): ${JSON.stringify(payload.errors)}`);
    }
}
