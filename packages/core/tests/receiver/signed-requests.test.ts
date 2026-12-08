import { describe, expect, it } from 'vite-plus/test';

import { SignedRequests } from '#src/receiver/SignedRequests';
import { createSigner, nowSeconds, signedRequest } from '#tests/utils/ed25519';

const STALE_SECONDS = 600;

describe('SignedRequests', () => {
    it('returns the parsed body when the signature matches', async () => {
        const signer = await createSigner();
        const read = await new SignedRequests(signer.publicKeyHex).read(await signedRequest(signer, '{"type":1}'));

        expect(read).toMatchObject({ kind: 'verified', payload: { type: 1 } });
    });

    it('answers 401 to a request without the signature headers', async () => {
        const signer = await createSigner();
        const unsigned = new Request('https://bot.example/', { method: 'POST', body: '{"type":1}' });
        const read = await new SignedRequests(signer.publicKeyHex).read(unsigned);

        expect(read).toMatchObject({ kind: 'rejected', outcome: 'unsigned', response: { status: 401 } });
    });

    it('answers 401 to a timestamp outside the replay window', async () => {
        const signer = await createSigner();
        const stale = await signedRequest(signer, '{"type":1}', String(nowSeconds() - STALE_SECONDS));
        const read = await new SignedRequests(signer.publicKeyHex).read(stale);

        expect(read).toMatchObject({ kind: 'rejected', outcome: 'stale', response: { status: 401 } });
    });

    it('answers 401 to a signature from another key', async () => {
        const signer = await createSigner();
        const other = await createSigner();
        const read = await new SignedRequests(other.publicKeyHex).read(await signedRequest(signer, '{"type":1}'));

        expect(read).toMatchObject({ kind: 'rejected', outcome: 'bad-signature', response: { status: 401 } });
    });

    it('answers 400 to a signed body that is not JSON', async () => {
        const signer = await createSigner();
        const read = await new SignedRequests(signer.publicKeyHex).read(await signedRequest(signer, 'not json'));

        expect(read).toMatchObject({ kind: 'rejected', outcome: 'bad-body', response: { status: 400 } });
    });

    it('flags a replayed signature as a duplicate', async () => {
        const signer = await createSigner();
        const signed = new SignedRequests(signer.publicKeyHex);
        const read = await signed.read(await signedRequest(signer, '{"type":1}'));
        if (read.kind !== 'verified') throw new Error('expected a verified read');

        expect(signed.unseen(read.signature, read.timestampMs)).toBe(true);
        expect(signed.unseen(read.signature, read.timestampMs)).toBe(false);
    });
});
