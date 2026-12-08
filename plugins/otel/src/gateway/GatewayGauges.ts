import { ATTR, METRIC } from '#src/plugin/names';

import type { BatchObservableCallback, Meter, ObservableGauge } from '@opentelemetry/api';
import type { CoreBase } from '@seedcord/core';
import type { Core } from '@seedcord/gateway';

type Ws = Core['bot']['client']['ws'];
type Shard = NonNullable<ReturnType<Ws['shards']['get']>>;

interface GaugedClient {
    readonly ws: Pick<Ws, 'ping' | 'status'> & {
        readonly shards: ReadonlyMap<number, Pick<Shard, 'ping' | 'status'>>;
    };
}

export function isGatewayCore(core: CoreBase): core is Core {
    return core.transport === 'gateway';
}

export class GatewayGauges implements Disposable {
    private readonly callback: BatchObservableCallback;
    private readonly ping: ObservableGauge;
    private readonly status: ObservableGauge;

    constructor(
        private readonly meter: Meter,
        client: GaugedClient
    ) {
        this.ping = meter.createObservableGauge(METRIC.gatewayPing, { unit: 'ms' });
        this.status = meter.createObservableGauge(METRIC.gatewayStatus);
        this.callback = (result) => {
            result.observe(this.ping, client.ws.ping);
            result.observe(this.status, client.ws.status);
            for (const [id, shard] of client.ws.shards) {
                result.observe(this.ping, shard.ping, { [ATTR.shard]: id });
                result.observe(this.status, shard.status, { [ATTR.shard]: id });
            }
        };
        meter.addBatchObservableCallback(this.callback, [this.ping, this.status]);
    }

    public [Symbol.dispose](): void {
        this.meter.removeBatchObservableCallback(this.callback, [this.ping, this.status]);
    }
}
