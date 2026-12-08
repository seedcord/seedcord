import { describe, expect, it, vi } from 'vite-plus/test';

import { TunnelRouter } from '#commands/dev/tunnel/TunnelRouter';
import { silentLogger } from '#tests/silentLogger';

import type { DevBot } from '#commands/dev/tunnel/AppEndpoints';
import type { TunnelCoordinator } from '#commands/dev/tunnel/TunnelCoordinator';
import type { ResolvedTunnel } from '#core/config/schema';
import type { ILogger } from '@seedcord/types';
import type { SeedcordInstance } from '@seedcord/types/internal';

const QUICK: ResolvedTunnel = { mode: 'quick' };
const OFF: ResolvedTunnel = { mode: 'off' };

function at(port: number): DevBot {
    // justified: the router passes the instance through to the coordinator untouched
    return { instance: {} as SeedcordInstance, endpoints: { port, interactions: true, webhookTypes: [] } };
}

const NOTHING_TO_POST: DevBot = { ...at(1), endpoints: { port: false, interactions: false, webhookTypes: [] } };

// justified: the router reads only onEndpoints and stop off the coordinator
function fakeCoordinator(overrides: Partial<TunnelCoordinator> = {}): TunnelCoordinator {
    return { onEndpoints: () => Promise.resolve(), stop: () => Promise.resolve(), ...overrides } as TunnelCoordinator;
}

function router(coordinator: TunnelCoordinator | undefined, logger: ILogger = silentLogger): TunnelRouter {
    return new TunnelRouter(() => coordinator, logger);
}

describe('TunnelRouter', () => {
    it('reports a coordinator that fails to build and resolves', async () => {
        const error = vi.fn();
        const boom = new Error('cloudflared lookup exploded');
        const routing = new TunnelRouter(
            () => {
                throw boom;
            },
            { ...silentLogger, error }
        );

        await expect(routing.route(QUICK, at(1))).resolves.toBeUndefined();

        expect(error).toHaveBeenCalledOnce();
        expect(error.mock.calls[0]?.[1]).toBe(boom);
    });

    it("hands the bot's endpoints to the coordinator", async () => {
        const onEndpoints = vi.fn().mockResolvedValue(undefined);

        await router(fakeCoordinator({ onEndpoints })).route(QUICK, at(4321));

        expect(onEndpoints).toHaveBeenCalledExactlyOnceWith(at(4321));
    });

    it("doesn't open a tunnel or warn when the config turns the tunnel off", async () => {
        const onEndpoints = vi.fn().mockResolvedValue(undefined);
        const warn = vi.fn();

        await router(fakeCoordinator({ onEndpoints }), { ...silentLogger, warn }).route(OFF, at(4321));

        expect(onEndpoints).not.toHaveBeenCalled();
        expect(warn).not.toHaveBeenCalled();
    });

    it("stops the running tunnel when a restarted bot doesn't take interactions or webhook events", async () => {
        const onEndpoints = vi.fn().mockResolvedValue(undefined);
        const stop = vi.fn().mockResolvedValue(undefined);
        const routing = router(fakeCoordinator({ onEndpoints, stop }));

        await routing.route(QUICK, at(1));
        await routing.route(QUICK, NOTHING_TO_POST);

        expect(onEndpoints).toHaveBeenCalledOnce();
        expect(stop).toHaveBeenCalledOnce();
    });

    it('shows the install command once when cloudflared is absent', async () => {
        const warn = vi.fn();
        const routing = router(undefined, { ...silentLogger, warn });

        await routing.route(QUICK, at(1));
        await routing.route(QUICK, at(2));

        expect(warn).toHaveBeenCalledOnce();
    });

    it('stop resolves without a coordinator', async () => {
        await expect(router(undefined).stop()).resolves.toBeUndefined();
    });

    it('stop reaches the coordinator', async () => {
        const stop = vi.fn().mockResolvedValue(undefined);
        const routing = router(fakeCoordinator({ stop }));
        await routing.route(QUICK, at(1));

        await routing.stop();

        expect(stop).toHaveBeenCalledOnce();
    });

    it('builds the coordinator once across restarts', async () => {
        const make = vi.fn(() => fakeCoordinator());
        const routing = new TunnelRouter(make, silentLogger);

        await routing.route(QUICK, at(1));
        await routing.route(QUICK, at(2));

        expect(make).toHaveBeenCalledOnce();
    });

    it('rebuilds on a restart that changed the url', async () => {
        const stopStale = vi.fn().mockResolvedValue(undefined);
        const onFreshEndpoints = vi.fn().mockResolvedValue(undefined);
        const make = vi
            .fn()
            .mockReturnValueOnce(fakeCoordinator({ stop: stopStale }))
            .mockReturnValueOnce(fakeCoordinator({ onEndpoints: onFreshEndpoints }));
        const routing = new TunnelRouter(make, silentLogger);

        await routing.route({ mode: 'url', url: 'https://stale.example.com' }, at(1));
        await routing.route({ mode: 'url', url: 'https://fresh.example.com' }, at(2));

        expect(make).toHaveBeenCalledTimes(2);
        expect(make.mock.calls[1]?.[0]).toEqual({ mode: 'url', url: 'https://fresh.example.com' });
        expect(stopStale).toHaveBeenCalledOnce();
        expect(onFreshEndpoints).toHaveBeenCalledExactlyOnceWith(at(2));
    });

    it('stops the running tunnel when a restart turns it off', async () => {
        const stop = vi.fn().mockResolvedValue(undefined);
        const routing = new TunnelRouter(() => fakeCoordinator({ stop }), silentLogger);

        await routing.route({ mode: 'url', url: 'https://stale.example.com' }, at(1));
        await routing.route(OFF, at(2));

        expect(stop).toHaveBeenCalledOnce();
    });

    it('reports a coordinator that fails to stop and resolves', async () => {
        const warn = vi.fn();
        const boom = new Error('cloudflared refused to close');
        const routing = router(fakeCoordinator({ stop: () => Promise.reject(boom) }), { ...silentLogger, warn });

        await routing.route(QUICK, at(1));

        await expect(routing.stop()).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
        expect(warn.mock.calls[0]?.[1]).toBe(boom);
    });

    it('routes a configured url without asking for cloudflared', async () => {
        const onEndpoints = vi.fn().mockResolvedValue(undefined);
        const warn = vi.fn();
        const configured: ResolvedTunnel = { mode: 'url', url: 'https://bot.example.com' };

        await router(fakeCoordinator({ onEndpoints }), { ...silentLogger, warn }).route(configured, at(4321));

        expect(onEndpoints).toHaveBeenCalledExactlyOnceWith(at(4321));
        expect(warn).not.toHaveBeenCalled();
    });
});
