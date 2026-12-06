import { describe, expect, it } from 'vite-plus/test';

import { TokenVault } from '#src/TokenVault';

import type { SavedTokens, TokenStore } from '#src/TokenVault';
import type { EpochMs } from '@seedcord/types';

const APP_ID = '1564002376115949650';
const SECRET = 'client-secret';

const TOKENS: SavedTokens = {
    accessToken: 'access-token-value',
    refreshToken: 'refresh-token-value',
    // justified: any timestamp does for a record that only gets saved and read back
    expiresAt: 1_800_000_000_000 as EpochMs,
    scopes: ['identify', 'guilds']
};

function vaultOn(store: TokenStore, secret = SECRET): TokenVault {
    return new TokenVault(store, APP_ID, secret);
}

describe('TokenVault', () => {
    it('reads back the tokens it saved for a user', async () => {
        const vault = vaultOn(new Map());

        await vault.save('111', TOKENS);

        expect(await vault.read('111')).toEqual(TOKENS);
        expect(await vault.read('222')).toBeUndefined();
    });

    it('stores the tokens encrypted', async () => {
        const store = new Map<string, string>();

        await vaultOn(store).save('111', TOKENS);

        const stored = store.get('111') ?? '';
        expect(store.size).toBe(1);
        expect(stored).not.toContain(TOKENS.accessToken);
        expect(atob(stored)).not.toContain(TOKENS.accessToken);
    });

    it.each([
        ['text that is not base64', '%%% not base64 %%%'],
        ['an empty string', ''],
        ['a record cut short', 'AAAA']
    ])("doesn't open %s", async (_name, stored) => {
        expect(await vaultOn(new Map([['111', stored]])).read('111')).toBeUndefined();
    });

    it("doesn't open a record after the client secret changes", async () => {
        const store = new Map<string, string>();
        await vaultOn(store).save('111', TOKENS);

        expect(await vaultOn(store, 'rotated-secret').read('111')).toBeUndefined();
    });

    it("doesn't open a record copied under another user's id", async () => {
        const store = new Map<string, string>();
        const vault = vaultOn(store);
        await vault.save('111', TOKENS);

        store.set('222', store.get('111') ?? '');

        expect(await vault.read('222')).toBeUndefined();
    });

    it("keeps another process's login when replace() finds the record changed", async () => {
        const records = new Map<string, string>();
        const vault = vaultOn(records);
        await vault.save('111', TOKENS);
        const sent = records.get('111') ?? '';
        await vault.save('111', { ...TOKENS, refreshToken: 'second-login' });
        const third: SavedTokens = { ...TOKENS, refreshToken: 'third-login' };
        const store: TokenStore = {
            get: (userId) => records.get(userId),
            set: (userId, sealed) => records.set(userId, sealed),
            delete: (userId) => records.delete(userId),
            update: async (userId, next) => {
                const read = records.get(userId);
                // another process logs in here. a driver without versions allows that
                await vault.save(userId, third);
                const value = next(read);
                records.set(userId, value);
                return value;
            }
        };

        await expect(vaultOn(store).replace('111', sent, TOKENS)).resolves.toBe(false);
        await expect(vault.read('111')).resolves.toEqual(third);
    });

    it("deletes a user's tokens", async () => {
        const vault = vaultOn(new Map());
        await vault.save('111', TOKENS);

        await vault.delete('111');

        expect(await vault.read('111')).toBeUndefined();
    });
});
