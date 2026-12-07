import { metrics } from '@opentelemetry/api';

import { GatewayBridge } from './gatewayBridge';
import { SCOPE } from './names';
import { Otel as BaseOtel } from './Otel';

import type { Core } from '@seedcord/gateway';

export * from '.';

/**
 * The otel plugin on a gateway bot, from `@seedcord/plugin-otel/gateway`. `this.core` is a gateway
 * bot's `Core`, which types the gateway bus keys, and the discord.js client's websocket ping and
 * status report as gauges next to the plugin's other metrics. Importing this entry fixes the
 * transport, and attaching it to an http bot fails to compile.
 *
 * @example
 * ```ts
 * import { Otel } from '@seedcord/plugin-otel/gateway';
 *
 * seedcord.attach('otel', Otel, { endpoint: 'http://localhost:4318' });
 * ```
 */
export class Otel extends BaseOtel<Core> {
    #gateway: GatewayBridge | undefined;

    public override init(): void {
        super.init();
        if (this.options.traces === false && this.options.metrics === false) return;

        this.#gateway = new GatewayBridge(this.core.bus, this.core.bot.client, {
            meter: this.options.metrics === false ? undefined : metrics.getMeter(SCOPE),
            traces: this.options.traces !== false
        });
        this.#gateway.start();
    }

    public override async dispose(): Promise<void> {
        this.#gateway?.stop();
        await super.dispose();
    }
}
