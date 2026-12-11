import { isPlainObject } from '@seedcord/utils/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

import { isWebhookBody } from '#src/receiver/isWebhookBody';

import type { PluginRegistry } from '#src/plugin/PluginRegistry';
import type { WebhookReceiver } from '#src/receiver/WebhookReceiver';
import type { RequestEvent } from '#src/RequestEvent';

type Plugins = Pick<PluginRegistry, 'answer' | 'around'>;

// discord signs every interaction and webhook event with these two headers
export const SIGNATURE_HEADER = 'x-signature-ed25519';
export const TIMESTAMP_HEADER = 'x-signature-timestamp';

// seedcord dev sends this through a new tunnel to check that it reaches the bot before writing the url into discord.
// both transports pass it to the webhook receiver because it looks like a webhook event. the receiver answers 401
// because timestamp 0 has expired
export const TUNNEL_CHECK_REQUEST = {
    method: 'POST',
    headers: { [SIGNATURE_HEADER]: '00', [TIMESTAMP_HEADER]: '0', 'content-type': 'application/json' },
    body: JSON.stringify({ version: 1, application_id: '0', type: 0 })
} as const satisfies RequestInit;

export interface DiscordAnswers {
    readonly interactions?: ((request: Request) => Promise<Response>) | undefined;
    // seedcord dev reads the receiver's types to subscribe the app to them
    readonly webhookEvents?: Pick<WebhookReceiver, 'answer' | 'source'> | undefined;
}

type Signed = RequestEvent['discord'];

// discord signs interactions and webhook events with the same headers. only an interaction's body has a token
async function signedKind(request: Request): Promise<Signed> {
    if (request.method !== 'POST') return undefined;
    if (!request.headers.has(SIGNATURE_HEADER) || !request.headers.has(TIMESTAMP_HEADER)) return undefined;
    const body: unknown = await request
        .clone()
        .json()
        .catch(() => undefined);
    if (!isPlainObject(body)) return undefined;
    if (typeof body.token === 'string') return 'interaction';
    if (isWebhookBody(body)) return 'webhookEvent';
    return undefined;
}

function answerSigned(
    kind: NonNullable<Signed>,
    request: Request,
    discord: DiscordAnswers
): Promise<Response> | undefined {
    return kind === 'interaction' ? discord.interactions?.(request) : discord.webhookEvents?.answer(request);
}

// an interaction or webhook event that the bot can answer skips every plugin.
// otherwise their fetch() would use up part of discord's 3s deadline
async function answerDiscordOrPlugins(
    request: Request,
    kind: Signed,
    plugins: Plugins,
    discord: DiscordAnswers
): Promise<Response> {
    const answered = kind && (await answerSigned(kind, request, discord));
    if (answered) return answered;
    const fromPlugin = await plugins.answer(request);
    if (fromPlugin) return fromPlugin;
    return discord.interactions ? discord.interactions(request) : new Response(null, { status: HttpStatus.NotFound });
}

// each runtime answers its probes, health checks, and pages before it calls this
export async function answerRequest(request: Request, plugins: Plugins, discord: DiscordAnswers): Promise<Response> {
    const kind = await signedKind(request);
    return plugins.around.request(
        () => ({ request, discord: kind }),
        () => answerDiscordOrPlugins(request, kind, plugins, discord)
    );
}
