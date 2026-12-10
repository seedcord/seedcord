import { HttpStatus } from '@seedcord/utils/internal/http';

import { SIGNATURE_HEADER, TIMESTAMP_HEADER } from '#src/answerDiscordOrPlugins';

import { Ed25519Verifier } from './Ed25519Verifier';
import { ReplayGuard } from './ReplayGuard';

const decoder = new TextDecoder();

type Rejection = 'unsigned' | 'stale' | 'bad-signature' | 'bad-body';

export type SignedRead =
    | {
          readonly kind: 'verified';
          readonly payload: unknown;
          readonly body: Uint8Array<ArrayBuffer>;
          // returns false for a signature that came through before. That request is a replay
          claim(): boolean;
      }
    | { readonly kind: 'rejected'; readonly outcome: Rejection; readonly response: Response };

function rejected(outcome: Rejection, status: number): SignedRead {
    return { kind: 'rejected', outcome, response: new Response(null, { status }) };
}

// discord signs interactions and webhook events the same way
export class SignedRequests {
    private readonly verifier: Ed25519Verifier;
    private readonly replays = new ReplayGuard();

    constructor(publicKey: string) {
        this.verifier = new Ed25519Verifier(publicKey);
    }

    public async read(request: Request): Promise<SignedRead> {
        const signature = request.headers.get(SIGNATURE_HEADER);
        const timestamp = request.headers.get(TIMESTAMP_HEADER);
        if (signature === null || timestamp === null) return rejected('unsigned', HttpStatus.Unauthorized);

        const timestampMs = this.replays.fresh(timestamp);
        if (timestampMs === null) return rejected('stale', HttpStatus.Unauthorized);

        const body = new Uint8Array(await request.arrayBuffer());
        const verified = await this.verifier.verify(signature, timestamp, body);
        if (!verified) return rejected('bad-signature', HttpStatus.Unauthorized);

        let payload: unknown;
        try {
            payload = JSON.parse(decoder.decode(body));
        } catch {
            return rejected('bad-body', HttpStatus.BadRequest);
        }
        return { kind: 'verified', payload, body, claim: () => this.replays.unseen(signature, timestampMs) };
    }
}
