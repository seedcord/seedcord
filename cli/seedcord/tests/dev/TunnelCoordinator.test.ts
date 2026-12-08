import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { ApplicationWebhookEventType } from 'discord-api-types/v10';
import { describe, expect, it, vi } from 'vite-plus/test';

import { TunnelCoordinator } from '#commands/dev/tunnel/TunnelCoordinator';
import { silentLogger } from '#tests/silentLogger';

import type { DevBot } from '#commands/dev/tunnel/AppEndpoints';
import type { CoordinatorDeps, TunnelKind } from '#commands/dev/tunnel/TunnelCoordinator';
import type { SeedcordInstance } from '@seedcord/types/internal';

// justified: the coordinator passes the instance through to the endpoint untouched
const BOT: DevBot = {
    instance: {} as SeedcordInstance,
    endpoints: { port: false, interactions: true, webhookTypes: [] }
};

function at(port: number | false, bot: DevBot = BOT): DevBot {
    return { ...bot, endpoints: { ...bot.endpoints, port } };
}

function urlFor(port: number): string {
    return `https://p${String(port)}.trycloudflare.com`;
}

// shaped like the cloudflared tunnel the quick kind wraps
interface PortTunnel {
    open(signal: AbortSignal, port: number, onResolving?: () => void): Promise<string>;
    stop(): void;
}

type DepsOverrides = Partial<Omit<CoordinatorDeps, 'endpoint' | 'kind'>> & {
    endpoint?: Partial<CoordinatorDeps['endpoint']>;
    kind?: Partial<TunnelKind>;
    makeTunnel?: (onLost: () => void) => PortTunnel;
};

function portKind(makeTunnel: (onLost: () => void) => PortTunnel): TunnelKind {
    return {
        prepare: (port) => {
            if (port === false) return { warning: 'no port' };
            return {
                opening: `opening ${String(port)}`,
                makeTunnel: (onLost) => {
                    const tunnel = makeTunnel(onLost);
                    return {
                        open: (signal, onResolving) => tunnel.open(signal, port, onResolving),
                        stop: () => tunnel.stop()
                    };
                }
            };
        },
        failureHint: (tunnelStopped) => (tunnelStopped ? 'restart' : 'paste'),
        clearsEndpointOnStop: true
    };
}

function deps({ endpoint, kind, makeTunnel, ...overrides }: DepsOverrides = {}): CoordinatorDeps {
    const tunnelFor =
        makeTunnel ??
        ((): PortTunnel => ({ open: (_signal, port) => Promise.resolve(urlFor(port)), stop: () => undefined }));
    return {
        kind: { ...portKind(tunnelFor), ...kind },
        endpoint: { set: () => Promise.resolve(), clear: () => Promise.resolve(), reuse: () => true, ...endpoint },
        onStatus: () => undefined,
        logger: silentLogger,
        ...overrides
    };
}

describe('TunnelCoordinator', () => {
    it('opens the tunnel, then writes the endpoint', async () => {
        const order: string[] = [];
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({
                    open: (_signal, port) => {
                        order.push('open');
                        return Promise.resolve(urlFor(port));
                    },
                    stop: () => undefined
                }),
                endpoint: {
                    set: () => {
                        order.push('set');
                        return Promise.resolve();
                    },
                    clear: () => Promise.resolve()
                }
            })
        );

        await coordinator.onEndpoints(at(3000));

        expect(order).toEqual(['open', 'set']);
    });

    it('logs the port it is opening before the wait starts', async () => {
        const info = vi.fn();
        const coordinator = new TunnelCoordinator(deps({ logger: { ...silentLogger, info } }));

        await coordinator.onEndpoints(at(4321));

        expect(info.mock.calls[0]?.[0]).toContain('4321');
    });

    it('logs the tunnel url before the endpoint write', async () => {
        const order: string[] = [];
        const coordinator = new TunnelCoordinator(
            deps({
                endpoint: {
                    set: () => {
                        order.push('set');
                        return Promise.resolve();
                    },
                    clear: () => Promise.resolve()
                },
                logger: {
                    ...silentLogger,
                    info: (message: string) => {
                        if (message.includes(urlFor(3000))) order.push('url');
                    }
                }
            })
        );

        await coordinator.onEndpoints(at(3000));

        expect(order[0]).toBe('url');
    });

    it('kills the tunnel when discord refuses the endpoint and points at a restart', async () => {
        const stop = vi.fn();
        const info = vi.fn();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({ open: (_signal, port) => Promise.resolve(urlFor(port)), stop }),
                endpoint: {
                    set: () =>
                        Promise.reject(new SeedcordError(SeedcordErrorCode.CliTunnelNotVerified, [urlFor(3000)])),
                    clear: () => Promise.resolve()
                },
                logger: { ...silentLogger, info }
            })
        );

        await coordinator.onEndpoints(at(3000));

        expect(stop).toHaveBeenCalledOnce();
        expect(info.mock.calls.at(-1)?.[0]).toBe('restart');
    });

    it('leaves the tunnel running when it never became reachable and offers the paste', async () => {
        const stop = vi.fn();
        const set = vi.fn<CoordinatorDeps['endpoint']['set']>().mockResolvedValue();
        const info = vi.fn();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({
                    open: () => Promise.reject(new SeedcordError(SeedcordErrorCode.CliTunnelUnreachable, ['x', 10])),
                    stop
                }),
                endpoint: { set, clear: () => Promise.resolve() },
                logger: { ...silentLogger, info }
            })
        );

        await coordinator.onEndpoints(at(3000));

        expect(set).not.toHaveBeenCalled();
        expect(stop).not.toHaveBeenCalled();
        expect(info.mock.calls.at(-1)?.[0]).toBe('paste');
    });

    it('stops a tunnel left over from a failed attempt', async () => {
        const stop = vi.fn();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({
                    open: () => Promise.reject(new SeedcordError(SeedcordErrorCode.CliTunnelUnreachable, ['x', 10])),
                    stop
                })
            })
        );
        await coordinator.onEndpoints(at(3000));
        expect(stop).not.toHaveBeenCalled();

        await coordinator.stop();

        expect(stop).toHaveBeenCalledOnce();
    });

    it('opens a replacement after a loss on the same port', async () => {
        const open = vi.fn<PortTunnel['open']>().mockResolvedValue(urlFor(3000));
        let lose = (): void => undefined;
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: (onLost) => {
                    lose = onLost;
                    return { open, stop: () => undefined };
                }
            })
        );

        await coordinator.onEndpoints(at(3000));
        lose();
        await coordinator.onEndpoints(at(3000));

        expect(open).toHaveBeenCalledTimes(2);
    });

    it('reports a lost tunnel', async () => {
        const onStatus = vi.fn();
        let lose = (): void => undefined;
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: (onLost) => {
                    lose = onLost;
                    return { open: (_signal, port) => Promise.resolve(urlFor(port)), stop: () => undefined };
                },
                onStatus
            })
        );
        await coordinator.onEndpoints(at(3000));

        lose();

        expect(onStatus).toHaveBeenLastCalledWith('lost');
    });

    it('leaves a configured endpoint in place on stop', async () => {
        const clear = vi.fn<CoordinatorDeps['endpoint']['clear']>().mockResolvedValue();
        const coordinator = new TunnelCoordinator(
            deps({ kind: { clearsEndpointOnStop: false }, endpoint: { set: () => Promise.resolve(), clear } })
        );
        await coordinator.onEndpoints(at(3000));

        await coordinator.stop();

        expect(clear).not.toHaveBeenCalled();
    });

    it('writes the endpoint the tunnel reported', async () => {
        const set = vi.fn<CoordinatorDeps['endpoint']['set']>().mockResolvedValue();
        const coordinator = new TunnelCoordinator(deps({ endpoint: { set, clear: () => Promise.resolve() } }));

        await coordinator.onEndpoints(at(4321));

        expect(set).toHaveBeenCalledExactlyOnceWith(urlFor(4321), expect.any(AbortSignal), at(4321));
    });

    it("doesn't reopen the tunnel when the port is unchanged", async () => {
        const open = vi.fn<PortTunnel['open']>().mockResolvedValue(urlFor(3000));
        const coordinator = new TunnelCoordinator(deps({ makeTunnel: () => ({ open, stop: () => undefined }) }));

        await coordinator.onEndpoints(at(3000));
        await coordinator.onEndpoints(at(3000));

        expect(open).toHaveBeenCalledOnce();
    });

    it('hands a restarted bot to the endpoint it kept, and sets the url again once the endpoint lost it', async () => {
        const open = vi.fn<PortTunnel['open']>().mockResolvedValue(urlFor(3000));
        const set = vi.fn<CoordinatorDeps['endpoint']['set']>().mockResolvedValue();
        const reuse = vi.fn<CoordinatorDeps['endpoint']['reuse']>().mockReturnValue(true);
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({ open, stop: () => undefined }),
                endpoint: { set, reuse }
            })
        );
        // justified: the coordinator passes the instance through to the endpoint untouched
        const restarted = at(3000, { ...BOT, instance: {} as SeedcordInstance });

        await coordinator.onEndpoints(at(3000));
        await coordinator.onEndpoints(restarted);
        expect(reuse).toHaveBeenLastCalledWith(urlFor(3000), restarted);

        reuse.mockReturnValue(false);
        await coordinator.onEndpoints(restarted);

        expect(open).toHaveBeenCalledOnce();
        expect(set.mock.calls.map(([url]) => url)).toEqual([urlFor(3000), urlFor(3000)]);
    });

    it('replaces a tunnel on the same port that never went live', async () => {
        const stopped: string[] = [];
        let made = 0;
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => {
                    const label = `t${String(++made)}`;
                    return {
                        open: (_signal, port) =>
                            label === 't1' ? new Promise<string>(() => undefined) : Promise.resolve(urlFor(port)),
                        stop: () => stopped.push(label)
                    };
                }
            })
        );

        void coordinator.onEndpoints(at(3000));
        await coordinator.onEndpoints(at(3000));

        expect(made).toBe(2);
        expect(stopped).toEqual(['t1']);
    });

    it('replaces the tunnel when a restart binds a different port', async () => {
        const open = vi.fn<PortTunnel['open']>().mockResolvedValue(urlFor(1));
        const stop = vi.fn();
        const coordinator = new TunnelCoordinator(deps({ makeTunnel: () => ({ open, stop }) }));

        await coordinator.onEndpoints(at(3000));
        await coordinator.onEndpoints(at(3001));

        expect(stop).toHaveBeenCalledOnce();
        expect(open).toHaveBeenCalledTimes(2);
    });

    describe("when the kind doesn't have a tunnel target", () => {
        it('stops the live tunnel and warns', async () => {
            const stop = vi.fn();
            const clear = vi.fn<CoordinatorDeps['endpoint']['clear']>().mockResolvedValue();
            const warn = vi.fn();
            const coordinator = new TunnelCoordinator(
                deps({
                    makeTunnel: () => ({ open: (_signal, port) => Promise.resolve(urlFor(port)), stop }),
                    endpoint: { set: () => Promise.resolve(), clear },
                    logger: { ...silentLogger, warn }
                })
            );

            await coordinator.onEndpoints(at(3000));
            await coordinator.onEndpoints(at(false));

            expect(stop).toHaveBeenCalledOnce();
            expect(clear).toHaveBeenCalledOnce();
            expect(warn).toHaveBeenCalledExactlyOnceWith('no port');
        });

        it("doesn't clear the endpoint when no tunnel ran before", async () => {
            const clear = vi.fn<CoordinatorDeps['endpoint']['clear']>().mockResolvedValue();
            const coordinator = new TunnelCoordinator(deps({ endpoint: { set: () => Promise.resolve(), clear } }));

            await coordinator.onEndpoints(at(false));

            expect(clear).not.toHaveBeenCalled();
        });
    });

    it('a superseded attempt stops its own tunnel quietly', async () => {
        const stopped: string[] = [];
        const slow = Promise.withResolvers<string>();
        const onStatus = vi.fn();
        let made = 0;
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => {
                    const label = `t${String(++made)}`;
                    return {
                        open: (_signal, port) => (label === 't1' ? slow.promise : Promise.resolve(urlFor(port))),
                        stop: () => stopped.push(label)
                    };
                },
                onStatus
            })
        );

        const stale = coordinator.onEndpoints(at(3000));
        await coordinator.onEndpoints(at(3001));
        slow.resolve(urlFor(3000));
        await stale;

        expect(stopped).toEqual(['t1']);
        expect(onStatus).toHaveBeenLastCalledWith('live');
    });

    it('stops a tunnel that opens after stop was called', async () => {
        const stopped: string[] = [];
        const slow = Promise.withResolvers<string>();
        const coordinator = new TunnelCoordinator(
            deps({ makeTunnel: () => ({ open: () => slow.promise, stop: () => stopped.push('t1') }) })
        );

        const opening = coordinator.onEndpoints(at(3000));
        await coordinator.stop();
        slow.resolve(urlFor(3000));
        await opening;

        expect(stopped).toEqual(['t1']);
    });

    it('logs an error and keeps the session running when the endpoint write fails', async () => {
        const error = vi.fn();
        const coordinator = new TunnelCoordinator(
            deps({
                endpoint: { set: () => Promise.reject(new Error('403')), clear: () => Promise.resolve() },
                logger: { ...silentLogger, error }
            })
        );

        await expect(coordinator.onEndpoints(at(3000))).resolves.toBeUndefined();
        expect(error).toHaveBeenCalledOnce();
    });

    it('retries the same port after a failure', async () => {
        const open = vi.fn<PortTunnel['open']>().mockResolvedValue(urlFor(3000));
        const set = vi
            .fn<CoordinatorDeps['endpoint']['set']>()
            .mockRejectedValueOnce(new Error('403'))
            .mockResolvedValueOnce();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({ open, stop: () => undefined }),
                endpoint: { set, clear: () => Promise.resolve() }
            })
        );

        await coordinator.onEndpoints(at(3000));
        await coordinator.onEndpoints(at(3000));

        expect(open).toHaveBeenCalledTimes(2);
    });

    it('reports each step up to live, and clears the status on stop', async () => {
        const onStatus = vi.fn();
        const coordinator = new TunnelCoordinator(deps({ onStatus }));

        await coordinator.onEndpoints(at(3000));
        expect(onStatus.mock.calls.flat()).toEqual(['opening', 'registering', 'live']);

        await coordinator.stop();
        expect(onStatus).toHaveBeenLastCalledWith(null);
    });

    it('reports resolving once the tunnel hands back its hostname', async () => {
        const onStatus = vi.fn();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({
                    open: (_signal, port, onResolving) => {
                        onResolving?.();
                        return Promise.resolve(urlFor(port));
                    },
                    stop: () => undefined
                }),
                onStatus
            })
        );

        await coordinator.onEndpoints(at(3000));

        expect(onStatus.mock.calls.flat()).toEqual(['opening', 'resolving', 'registering', 'live']);
    });

    it('clears the status when the setup fails', async () => {
        const onStatus = vi.fn();
        const coordinator = new TunnelCoordinator(
            deps({
                endpoint: { set: () => Promise.reject(new Error('403')), clear: () => Promise.resolve() },
                onStatus
            })
        );

        await coordinator.onEndpoints(at(3000));

        expect(onStatus.mock.calls.flat()).toEqual(['opening', 'registering', null]);
    });

    it('stop kills the tunnel and clears the endpoint', async () => {
        const stop = vi.fn();
        const clear = vi.fn<CoordinatorDeps['endpoint']['clear']>().mockResolvedValue();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({ open: () => Promise.resolve(urlFor(1)), stop }),
                endpoint: { set: () => Promise.resolve(), clear }
            })
        );
        await coordinator.onEndpoints(at(3000));

        await coordinator.stop();

        expect(stop).toHaveBeenCalledOnce();
        expect(clear).toHaveBeenCalledOnce();
    });

    it('warns and resolves when the clearing patch fails', async () => {
        const warn = vi.fn();
        const coordinator = new TunnelCoordinator(
            deps({
                endpoint: { set: () => Promise.resolve(), clear: () => Promise.reject(new Error('401')) },
                logger: { ...silentLogger, warn }
            })
        );
        await coordinator.onEndpoints(at(3000));

        await expect(coordinator.stop()).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
    });

    it("stop doesn't stop a tunnel or clear the endpoint before a tunnel opens", async () => {
        const stop = vi.fn();
        const clear = vi.fn<CoordinatorDeps['endpoint']['clear']>().mockResolvedValue();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({ open: () => Promise.resolve(urlFor(1)), stop }),
                endpoint: { set: () => Promise.resolve(), clear }
            })
        );

        await coordinator.stop();

        expect(stop).not.toHaveBeenCalled();
        expect(clear).not.toHaveBeenCalled();
    });
});

describe('TunnelCoordinator webhook event types', () => {
    it('writes the endpoints again on the same tunnel when the bot reports a new type', async () => {
        const open = vi.fn<PortTunnel['open']>().mockResolvedValue(urlFor(3000));
        const set = vi.fn<CoordinatorDeps['endpoint']['set']>().mockResolvedValue();
        const coordinator = new TunnelCoordinator(
            deps({
                makeTunnel: () => ({ open, stop: () => undefined }),
                // like the real endpoints, reuse() returns false once the types change
                endpoint: { set, reuse: (_url, bot) => bot.endpoints.webhookTypes.length === 0 }
            })
        );
        const authorized = at(3000, {
            ...BOT,
            endpoints: { ...BOT.endpoints, webhookTypes: [ApplicationWebhookEventType.ApplicationAuthorized] }
        });

        await coordinator.onEndpoints(at(3000));
        await coordinator.onEndpoints(authorized);

        expect(open).toHaveBeenCalledOnce();
        expect(set.mock.calls.map((call) => call[2])).toEqual([at(3000), authorized]);
    });
});
