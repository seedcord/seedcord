import { LoggerChannelRegistry } from '@seedcord/logger';
import { Envapter, PortableSource } from 'envapt';

import { Seedcord } from '#src/edge/Seedcord';
import { registerBakedIds } from '#tests/helpers/bakedIds';
import { createSigner } from '#tests/helpers/ed25519';
import { VALID_TOKEN } from '#tests/helpers/fixtures';

import type { HttpEdgeConfig } from '#interfaces/Config';
import type { Signer } from '#tests/helpers/ed25519';
import type { BakedIds } from '@seedcord/core/internal';

interface Folders {
    handlers?: string;
    subscribers?: string;
}

export function edgeConfig(folders: Folders = {}): HttpEdgeConfig {
    return {
        bot: { interactions: { path: folders.handlers ?? null }, commands: { path: null } },
        ...(folders.subscribers && { subscribers: { path: folders.subscribers } })
    };
}

export async function signedEnv(ids: Partial<BakedIds> = {}): Promise<Signer & Disposable> {
    const signer = await createSigner();
    Envapter.useSource(new PortableSource({ DISCORD_BOT_TOKEN: VALID_TOKEN }));
    return { ...signer, ...registerBakedIds({ ...ids, publicKey: signer.publicKeyHex }) };
}

// a subclass so dispose can call the protected `release()` and free the slot for the next test's bot
export class EdgeBot extends Seedcord implements Disposable {
    public [Symbol.dispose](): void {
        Seedcord.release();
        LoggerChannelRegistry.instance.reset();
    }
}
