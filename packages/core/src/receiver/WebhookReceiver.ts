import { isPlainObject } from '@seedcord/utils/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { ApplicationWebhookEventType, ApplicationWebhookType } from 'discord-api-types/v10';

import { waitUntil } from '#src/requestScope';

import { SignedRequests } from './SignedRequests';
import { WebhookEvents } from './WebhookEvents';

import type { Kv } from '#src/kv/Kv';
import type { KvCollection } from '#src/kv/KvCollection';
import type { WebhookEventName, WebhookEventPayloads } from './WebhookEvents';
import type { WebhookEventSource } from './WebhookEventSource';

// discord gave up on one event after 15 attempts over about 9 minutes
const RETRY_WINDOW_MS = 10 * 60 * 1000;
const ZONED = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const HEX_RADIX = 16;

interface Claim {
    readonly token: string;
}

interface WebhookBody {
    readonly type: number;
    readonly event?: { readonly type: string; readonly timestamp: string; readonly data?: unknown };
}

const NAME_BY_TYPE: ReadonlyMap<string, WebhookEventName> = new Map(
    Object.entries(WebhookEvents).map(([key, name]) => [
        // safe because WebhookEvents.ts checks that its keys are keys of this enum
        ApplicationWebhookEventType[key as keyof typeof WebhookEvents],
        name
    ])
);

// discord-api-types marks event and data as required. A ping has neither
function isWebhookBody(payload: unknown): payload is WebhookBody {
    if (!isPlainObject(payload) || payload.version !== 1 || typeof payload.application_id !== 'string') return false;
    if (payload.type === ApplicationWebhookType.Ping) return true;
    const { event } = payload;
    return (
        payload.type === ApplicationWebhookType.Event &&
        isPlainObject(event) &&
        typeof event.type === 'string' &&
        typeof event.timestamp === 'string'
    );
}

// discord sends the timestamp without a zone and means UTC. Date reads a time without a zone as local time
function sentAtOf(timestamp: string): Date {
    return new Date(ZONED.test(timestamp) ? timestamp : `${timestamp}Z`);
}

async function sha256Hex(body: Uint8Array<ArrayBuffer>): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
    return Array.from(digest, (byte) => byte.toString(HEX_RADIX).padStart(2, '0')).join('');
}

const noContent = (): Response => new Response(null, { status: HttpStatus.NoContent });

export class WebhookReceiver {
    private readonly signed: SignedRequests;
    private readonly claims: KvCollection<Claim>;

    constructor(
        publicKey: string,
        kv: Kv,
        private readonly source: WebhookEventSource
    ) {
        this.signed = new SignedRequests(publicKey);
        this.claims = kv.collection<Claim>('webhook-events');
    }

    // every signed delivery gets its 204 before a handler runs because discord stops sending after too many failures
    public async answer(request: Request): Promise<Response> {
        const read = await this.signed.read(request);
        if (read.kind === 'rejected') return read.response;

        const { payload } = read;
        if (!isWebhookBody(payload)) return new Response(null, { status: HttpStatus.BadRequest });

        // a ping doesn't have an event
        const { event } = payload;
        const name = event && NAME_BY_TYPE.get(event.type);
        if (!event || !name || !(await this.firstDelivery(read.body))) return noContent();

        // safe because Discord signed the payload. Its event type sets the data's shape
        const args = [event.data, sentAtOf(event.timestamp)] as WebhookEventPayloads[typeof name];
        waitUntil(this.source.emit(name, args));
        return noContent();
    }

    // true for the first delivery of a body. a retry from discord repeats the body byte for byte
    private async firstDelivery(body: Uint8Array<ArrayBuffer>): Promise<boolean> {
        const token = crypto.randomUUID();
        const claim = await this.claims.update(
            await sha256Hex(body),
            (current) => current ?? { token },
            RETRY_WINDOW_MS
        );
        return claim.token === token;
    }
}
