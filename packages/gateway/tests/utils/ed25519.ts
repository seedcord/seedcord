const encoder = new TextEncoder();
const HEX_RADIX = 16;

function toHex(bytes: ArrayBuffer): string {
    return new Uint8Array(bytes)
        .values()
        .map((byte) => byte.toString(HEX_RADIX).padStart(2, '0'))
        .toArray()
        .join('');
}

export interface Signer {
    publicKeyHex: string;
    signedRequest(payload: string): Promise<Request>;
}

export async function createSigner(): Promise<Signer> {
    // justified: @types/node doesn't declare a CryptoKeyPair global, and generateKey('Ed25519') returns a pair
    const pair = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as {
        publicKey: CryptoKey;
        privateKey: CryptoKey;
    };
    return {
        publicKeyHex: toHex(await crypto.subtle.exportKey('raw', pair.publicKey)),
        signedRequest: async (payload) => {
            const timestamp = String(Math.floor(Date.now() / 1000));
            const body = encoder.encode(payload);
            const message = encoder.encode(timestamp + payload);
            const signature = toHex(await crypto.subtle.sign('Ed25519', pair.privateKey, message));
            return new Request('http://bot.test/', {
                method: 'POST',
                headers: { 'x-signature-ed25519': signature, 'x-signature-timestamp': timestamp },
                body
            });
        }
    };
}
