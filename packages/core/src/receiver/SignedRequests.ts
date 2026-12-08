import { SIGNATURE_HEADER, TIMESTAMP_HEADER } from '#src/answerPluginsOrInteractions';

import { Ed25519Verifier } from './Ed25519Verifier';
import { ReplayGuard } from './ReplayGuard';

const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;

const decoder = new TextDecoder();

type Rejection = 'unsigned' | 'stale' | 'bad-signature' | 'bad-body';

export type SignedRead =
    | { readonly kind: 'verified'; readonly payload: unknown; readonly signature: string; readonly timestampMs: number }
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
        if (signature === null || timestamp === null) return rejected('unsigned', UNAUTHORIZED);

        const timestampMs = this.replays.fresh(timestamp);
        if (timestampMs === null) return rejected('stale', UNAUTHORIZED);

        const body = new Uint8Array(await request.arrayBuffer());
        if (!(await this.verifier.verify(signature, timestamp, body))) return rejected('bad-signature', UNAUTHORIZED);

        try {
            return { kind: 'verified', payload: JSON.parse(decoder.decode(body)), signature, timestampMs };
        } catch {
            return rejected('bad-body', BAD_REQUEST);
        }
    }

    public unseen(signature: string, timestampMs: number): boolean {
        return this.replays.unseen(signature, timestampMs);
    }
}
