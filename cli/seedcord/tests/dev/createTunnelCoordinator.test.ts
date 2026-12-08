import { describe, expect, it, vi } from 'vite-plus/test';

import { createTunnelCoordinator, missingCloudflaredHint } from '#commands/dev/tunnel/createTunnelCoordinator';
import { TunnelCoordinator } from '#commands/dev/tunnel/TunnelCoordinator';
import { silentLogger } from '#tests/silentLogger';

import type { DevBot } from '#commands/dev/tunnel/AppEndpoints';
import type { SeedcordInstance } from '@seedcord/types/internal';

// justified: the coordinator hands the instance to the endpoint untouched
const UNBOUND: DevBot = {
    instance: {} as SeedcordInstance,
    endpoints: { port: false, interactions: true, webhookTypes: [] }
};

describe('createTunnelCoordinator', () => {
    it('returns undefined when the tunnel is off', () => {
        expect(createTunnelCoordinator(silentLogger, () => undefined, { mode: 'off' })).toBeUndefined();
    });

    it('returns undefined when a quick tunnel needs cloudflared and it is absent', () => {
        expect(
            createTunnelCoordinator(
                silentLogger,
                () => undefined,
                { mode: 'quick' },
                () => undefined
            )
        ).toBeUndefined();
    });

    it('builds a coordinator when cloudflared is on PATH', () => {
        const coordinator = createTunnelCoordinator(
            silentLogger,
            () => undefined,
            { mode: 'quick' },
            () => '/opt/homebrew/bin/cloudflared'
        );

        expect(coordinator).toBeInstanceOf(TunnelCoordinator);
    });

    it('warns that a quick tunnel needs the bot to listen on a port', async () => {
        const warn = vi.fn();
        const coordinator = createTunnelCoordinator(
            { ...silentLogger, warn },
            () => undefined,
            { mode: 'quick' },
            () => '/opt/homebrew/bin/cloudflared'
        );

        await coordinator?.onEndpoints(UNBOUND);

        expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('port: false'));
    });

    it('builds a coordinator for a configured url without looking for cloudflared', () => {
        const coordinator = createTunnelCoordinator(
            silentLogger,
            () => undefined,
            { mode: 'url', url: 'https://bot.example.com' },
            () => undefined
        );

        expect(coordinator).toBeInstanceOf(TunnelCoordinator);
    });
});

describe('missingCloudflaredHint', () => {
    it('gives the install command for the platform', () => {
        expect(missingCloudflaredHint('darwin')).toContain('brew install cloudflared');
    });

    it('offers a url you already serve alongside the install', () => {
        const hint = missingCloudflaredHint('darwin');

        expect(hint).toContain('tunnel');
        expect(hint).toContain('https://bot.example.com');
    });
});
