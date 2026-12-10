import { discordPostsTo } from '@seedcord/core/internal';

import { missingCloudflaredHint } from './createTunnelCoordinator';
import { TUNNEL_FAILED } from './TunnelCoordinator';

import type { ResolvedTunnel } from '#core/config/schema';
import type { DevBot } from './AppEndpoints';
import type { TunnelCoordinator } from './TunnelCoordinator';
import type { ILogger } from '@seedcord/types';

function same(a: ResolvedTunnel | undefined, b: ResolvedTunnel): boolean {
    if (a?.mode !== b.mode) return false;
    return a.mode === 'url' && b.mode === 'url' ? a.url === b.url : true;
}

export class TunnelRouter {
    private coordinator: TunnelCoordinator | undefined;
    private built: ResolvedTunnel | undefined;

    constructor(
        private readonly make: (tunnel: ResolvedTunnel) => TunnelCoordinator | undefined,
        private readonly logger: ILogger
    ) {}

    // the dev session calls this from a sync callback where a rejection would end up unhandled
    public route(tunnel: ResolvedTunnel, bot: DevBot): Promise<void> {
        return this.routeTo(tunnel, bot).catch((error: unknown) => {
            this.logger.error(TUNNEL_FAILED, error);
        });
    }

    private async routeTo(tunnel: ResolvedTunnel, bot: DevBot): Promise<void> {
        // this closes the tunnel once a restarted bot doesn't take interactions or webhook events because Discord keeps posting to an open one
        if (!discordPostsTo(bot.endpoints)) return this.stop();

        // each restart reloads the config
        if (!same(this.built, tunnel)) {
            // clearing the old endpoint must finish before the replacement sets its own
            await this.stop();
            this.built = tunnel;
            this.coordinator = tunnel.mode === 'off' ? undefined : this.make(tunnel);
            if (tunnel.mode !== 'off' && !this.coordinator) {
                this.logger.warn(missingCloudflaredHint(process.platform));
            }
        }

        await this.coordinator?.onEndpoints(bot);
    }

    // a rejection here would go unreported on the quit path
    public stop(): Promise<void> {
        const running = this.coordinator;
        this.coordinator = undefined;
        this.built = undefined;
        return (
            running?.stop().catch((error: unknown) => {
                this.logger.warn('Could not stop the tunnel', error);
            }) ?? Promise.resolve()
        );
    }
}
