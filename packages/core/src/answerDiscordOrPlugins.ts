import { isPlainObject } from '@seedcord/utils/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';

import type { PluginRegistry } from '#src/plugin/PluginRegistry';

// discord signs every interaction and webhook event with these two headers
export const SIGNATURE_HEADER = 'x-signature-ed25519';
export const TIMESTAMP_HEADER = 'x-signature-timestamp';

type Answer = (request: Request) => Promise<Response>;

export interface DiscordAnswers {
    readonly interactions?: Answer | undefined;
    readonly webhookEvents?: Answer | undefined;
}

// an interaction has a token and a webhook event doesn't
async function signedKind(request: Request): Promise<keyof DiscordAnswers | undefined> {
    if (request.method !== 'POST') return undefined;
    if (!request.headers.has(SIGNATURE_HEADER) || !request.headers.has(TIMESTAMP_HEADER)) return undefined;
    const body: unknown = await request
        .clone()
        .json()
        .catch(() => undefined);
    if (!isPlainObject(body)) return undefined;
    if (typeof body.token === 'string') return 'interactions';
    if ('version' in body && typeof body.application_id === 'string') return 'webhookEvents';
    return undefined;
}

// discord's requests skip every plugin because their fetch() would use up part of discord's 3s deadline
export async function answerDiscordOrPlugins(
    request: Request,
    plugins: Pick<PluginRegistry, 'answer'>,
    discord: DiscordAnswers
): Promise<Response> {
    const kind = await signedKind(request);
    const answer = kind && discord[kind];
    if (answer) return answer(request);
    const fromPlugin = await plugins.answer(request);
    if (fromPlugin) return fromPlugin;
    return discord.interactions ? discord.interactions(request) : new Response(null, { status: HttpStatus.NotFound });
}
