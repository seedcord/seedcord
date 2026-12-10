const HEX_RADIX = 16;

// node 24 doesn't have Uint8Array.prototype.toHex. Use it here once engines starts at node 26
export async function sha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    return Array.from(digest, (byte) => byte.toString(HEX_RADIX).padStart(2, '0')).join('');
}
