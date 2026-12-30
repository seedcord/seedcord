import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import type { WaitUntil } from './Connection';

const MS_PER_SECOND = 1000;
const encoder = new TextEncoder();

export interface AnswersRequests {
    fetch(request: Request, env?: unknown, ctx?: { waitUntil: WaitUntil }): Promise<Response>;
}

export class Signer {
    private constructor(
        public readonly publicKey: string,
        private readonly privateKey: CryptoKey
    ) {}

    public static async create(): Promise<Signer> {
        // justified: generateKey returns a pair for a signing algorithm
        const pair = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as {
            publicKey: CryptoKey;
            privateKey: CryptoKey;
        };
        const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
        return new Signer(Buffer.from(raw).toString('hex'), pair.privateKey);
    }

    public async post(bot: AnswersRequests, what: string, payload: object, waitUntil: WaitUntil): Promise<void> {
        const body = JSON.stringify(payload);
        const timestamp = String(Math.floor(Date.now() / MS_PER_SECOND));
        const signature = await crypto.subtle.sign('Ed25519', this.privateKey, encoder.encode(timestamp + body));
        const request = new Request('https://your-bot.example/', {
            method: 'POST',
            body,
            headers: {
                'content-type': 'application/json',
                'x-signature-ed25519': Buffer.from(signature).toString('hex'),
                'x-signature-timestamp': timestamp
            }
        });
        const response = await bot.fetch(request, {}, { waitUntil });
        if (response.ok) return;
        throw new SeedcordError(SeedcordErrorCode.TestingRequestRefused, [
            what,
            response.status,
            await response.text()
        ]);
    }
}
