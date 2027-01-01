import { Buffer } from 'node:buffer';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { once } from 'es-toolkit/function/once';

import type { OAuthScope } from './UserCalls';
import type { EpochMs } from '@seedcord/types';
import type { Promisable } from 'type-fest';

// discord gives the bot an access token and a refresh token for every user who logs in. anyone who has
// those can act as that user. the store can be a sqlite file or a redis that other things read too, and that's
// why saving them as plain text is a bad idea. this file scrambles them before they get saved.
//
// scrambling needs a secret key, and keeping it in the same database as the tokens wouldn't protect
// from anything really. the bot already has one secret that's never in the database, the discord client secret
// from the env. making the key out of that is good because the bot author doesn't set up anything new, and a
// leaked database alone gets you nothing. just that when you rotate the secret the users would have to log in
// again. that's fine though.
//
// the scrambling is AES-GCM. it hides the tokens, and unscrambling fails if
// anyone changed the record, even by one character. you never get wrong tokens back.
//
// saving one makes 12 new random bytes, the iv (initialization vector). without them, the same tokens saved
// twice would give the same record twice, and someone reading the database could tell. the iv isn't secret
// and unscrambling needs it, which is why it's stored right in front of the scrambled tokens. the store ends up
// with one string per user, the base64 of [iv][scrambled tokens]

/**
 * Where an `OAuthClient` keeps each user's tokens. Every value is one encrypted string, saved under the
 * user's id.
 *
 * A seedcord `KvCollection<string>` fits, and so does a `Map<string, string>`.
 */
export interface TokenStore {
    get(userId: string): Promisable<string | undefined>;
    set(userId: string, sealed: string): Promisable<unknown>;
    delete(userId: string): Promisable<unknown>;
    /**
     * Stores what `next` returns for the record under `userId`, like a `KvCollection`'s `update()`. When
     * `next` throws, it must not write. It has to rethrow the same error. The client saves refreshed
     * tokens through it when it's there. With a `KvCollection` and a `config.kv` driver that implements
     * `KvVersionedDriver`, the client then can't save a user's tokens again after another process
     * logged them out.
     */
    update?(userId: string, next: (sealed: string | undefined) => string): Promisable<unknown>;
}

export interface SavedTokens {
    accessToken: string;
    refreshToken: string;
    expiresAt: EpochMs;
    scopes: OAuthScope[];
}

export interface SealedTokens {
    tokens: SavedTokens;
    // kept so replace() can tell whether another process wrote the record since this read
    sealed: string;
}

// update() writes whatever its function returns. replace() throws this to stop the write
class RecordChanged extends Error {}

export function noSavedTokens(userId: string): SeedcordError {
    return new SeedcordError(SeedcordErrorCode.PluginOAuthLoginNeeded, [userId, 'never']);
}

// 12 bytes is what NIST recommends for an AES-GCM iv
const IV_BYTES = 12;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// AES needs a key of an exact size, and HKDF makes one from the client secret
async function deriveKey(clientId: string, clientSecret: string): Promise<CryptoKey> {
    const secret = await crypto.subtle.importKey('raw', encoder.encode(clientSecret), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
        {
            name: 'HKDF',
            hash: 'SHA-256',
            salt: encoder.encode(clientId),
            info: encoder.encode('seedcord oauth tokens')
        },
        secret,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

export class TokenVault {
    private readonly key: () => Promise<CryptoKey>;

    constructor(
        private readonly records: TokenStore,
        clientId: string,
        clientSecret: string
    ) {
        this.key = once(async () => deriveKey(clientId, clientSecret));
    }

    public async save(userId: string, tokens: SavedTokens): Promise<void> {
        await this.records.set(userId, await this.seal(userId, tokens));
    }

    // writes `tokens` only while the store still holds `sent`. resolves to false when another login or
    // refresh changed the record first. throws when another process deleted it
    public async replace(userId: string, sent: string, tokens: SavedTokens): Promise<boolean> {
        const sealed = await this.seal(userId, tokens);
        const unchanged = (current: string | undefined): string => {
            if (current === undefined) throw noSavedTokens(userId);
            if (current !== sent) throw new RecordChanged();
            return sealed;
        };
        try {
            if (this.records.update) await this.records.update(userId, unchanged);
            // a store without update(), like a Map, can still change between this read and the write
            else await this.records.set(userId, unchanged(await this.records.get(userId)));
            return true;
        } catch (error) {
            if (error instanceof RecordChanged) return false;
            throw error;
        }
    }

    public async read(userId: string): Promise<SavedTokens | undefined> {
        const read = await this.readSealed(userId);
        return read?.tokens;
    }

    public async readSealed(userId: string): Promise<SealedTokens | undefined> {
        const sealed = await this.records.get(userId);
        if (sealed === undefined) return undefined;

        // Buffer reads any string without throwing. a record that isn't ours fails at decrypt below
        const bytes = new Uint8Array(Buffer.from(sealed, 'base64'));
        const key = await this.key();
        const opened = await crypto.subtle
            .decrypt(this.cipher(bytes.subarray(0, IV_BYTES), userId), key, bytes.subarray(IV_BYTES))
            // this throws for a wrong key, a wrong user id, or a changed record. either way we don't
            // have tokens we can use
            .catch(() => undefined);
        if (!opened) return undefined;

        // justified: only seal() writes a record that this key opens
        return { tokens: JSON.parse(decoder.decode(opened)) as SavedTokens, sealed };
    }

    public async delete(userId: string): Promise<void> {
        await this.records.delete(userId);
    }

    private async seal(userId: string, tokens: SavedTokens): Promise<string> {
        const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
        const sealed = await crypto.subtle.encrypt(
            this.cipher(iv, userId),
            await this.key(),
            encoder.encode(JSON.stringify(tokens))
        );
        // iv first, then the encrypted tokens. readSealed() splits them at IV_BYTES
        const record = Buffer.alloc(IV_BYTES + sealed.byteLength);
        record.set(iv);
        record.set(new Uint8Array(sealed), IV_BYTES);
        return record.toString('base64');
    }

    private cipher(iv: Uint8Array<ArrayBuffer>, userId: string): Parameters<SubtleCrypto['encrypt']>[0] {
        return { name: 'AES-GCM', iv, additionalData: encoder.encode(userId) };
    }
}
