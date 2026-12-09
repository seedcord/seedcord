import { isPlainObject } from '@seedcord/utils/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

import type { PluginRegistry } from '#src/plugin/PluginRegistry';

// discord signs every interaction it posts with these two headers
export const SIGNATURE_HEADER = 'x-signature-ed25519';
export const TIMESTAMP_HEADER = 'x-signature-timestamp';

export type Interactions = (request: Request) => Promise<Response>;

type Plugins = Pick<PluginRegistry, 'answer' | 'around'>;

// discord signs its webhook events with the same headers. an interaction has a token and a webhook event doesn't
async function isInteraction(request: Request): Promise<boolean> {
    if (request.method !== 'POST') return false;
    if (!request.headers.has(SIGNATURE_HEADER) || !request.headers.has(TIMESTAMP_HEADER)) return false;
    const body: unknown = await request
        .clone()
        .json()
        .catch(() => undefined);
    return isPlainObject(body) && typeof body.token === 'string';
}

// an interaction skips every plugin because their fetch() would use up part of discord's 3s deadline
async function answerWith(
    plugins: Plugins,
    request: Request,
    interactions: Interactions | undefined
): Promise<Response> {
    if (interactions && (await isInteraction(request))) return interactions(request);
    const answered = await plugins.answer(request);
    if (answered) return answered;
    return interactions ? interactions(request) : new Response(null, { status: HttpStatus.NotFound });
}

// each runtime answers its probes, health checks, and pages before it calls this
export function answerRequest(
    plugins: Plugins,
    request: Request,
    interactions: Interactions | undefined
): Promise<Response> {
    return plugins.around.request(
        () => ({ request }),
        () => answerWith(plugins, request, interactions)
    );
}
