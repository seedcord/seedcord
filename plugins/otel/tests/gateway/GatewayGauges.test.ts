import { describe, expect, it } from 'vite-plus/test';

import { GatewayGauges } from '#src/gateway/GatewayGauges';
import { boot } from '#tests/utils/bot';
import { testMeter } from '#tests/utils/testMeter';

type GaugedClient = ConstructorParameters<typeof GatewayGauges>[1];

describe('gateway gauges', () => {
    it("reports the client's ping and status, overall and for each shard", async () => {
        await using bot = await boot({ transport: 'gateway' });

        const ping = await bot.points('discord.gateway.ping');
        expect(ping.map((point) => [point.attributes['discord.gateway.shard'], point.value])).toEqual([
            [undefined, 42],
            [3, 40]
        ]);
        const status = await bot.points('discord.gateway.status');
        expect(status.map((point) => point.value)).toEqual([0, 0]);
    });

    it("doesn't report them on an http bot", async () => {
        await using bot = await boot({ transport: 'http' });

        expect(await bot.points('discord.gateway.ping')).toEqual([]);
    });

    it("doesn't read the client after dispose", async () => {
        await using metrics = testMeter();
        const ws = { ping: 42, status: 0, shards: new Map() };
        const client: GaugedClient = { ws };

        const gauges = new GatewayGauges(metrics.meter, client);
        expect(await metrics.firstValue()).toBe(42);
        gauges[Symbol.dispose]();
        ws.ping = 90;

        // a cumulative reader repeats the last value it got
        expect(await metrics.firstValue()).toBe(42);
    });
});
