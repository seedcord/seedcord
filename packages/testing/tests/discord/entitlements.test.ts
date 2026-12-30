import { EntitlementType, GatewayDispatchEvents, InteractionType } from 'discord-api-types/v10';
import { expect, test } from 'vitest';

import { FakeServer } from './fakeDiscord';

import type { APIEntitlement } from 'discord-api-types/v10';

const { EntitlementCreate, EntitlementDelete } = GatewayDispatchEvents;

function entitlement(server: FakeServer, id: string, fields: Partial<APIEntitlement>): APIEntitlement {
    return {
        id,
        sku_id: '10',
        application_id: server.world.applicationId,
        type: EntitlementType.Purchase,
        deleted: false,
        starts_at: null,
        ends_at: null,
        ...fields
    };
}

test('the bot can list entitlements by their owner, their SKU, and whether they still work', async () => {
    const server = new FakeServer();
    const { world, guild } = server;
    const buyer = { user_id: guild.ownerId };
    const refunded = entitlement(server, '4', buyer);
    for (const added of [
        entitlement(server, '1', buyer),
        entitlement(server, '2', { guild_id: guild.id, sku_id: '20' }),
        entitlement(server, '3', { ...buyer, ends_at: new Date(Date.now() - 1000).toISOString() }),
        refunded
    ]) {
        world.entitlements.record(EntitlementCreate, added);
    }
    world.entitlements.record(EntitlementDelete, refunded);

    const idsAt = (query: string): Promise<string[]> =>
        server.idsAt(`/applications/${world.applicationId}/entitlements?${query}`);
    await expect(idsAt('')).resolves.toEqual(['1', '2', '3']);
    await expect(idsAt('exclude_ended=true')).resolves.toEqual(['1', '2']);
    await expect(idsAt('exclude_deleted=false')).resolves.toEqual(['1', '2', '3', '4']);
    await expect(idsAt(`user_id=${guild.ownerId}`)).resolves.toEqual(['1', '3']);
    await expect(idsAt(`guild_id=${guild.id}`)).resolves.toEqual(['2']);
    await expect(idsAt('sku_ids=20,30')).resolves.toEqual(['2']);
    await expect(idsAt('after=1&limit=1')).resolves.toEqual(['2']);
});

test('an interaction only has active entitlements of its user or its server', () => {
    const server = new FakeServer();
    const { discord, world, guild } = server;
    const buyer = world.addMember(guild, world.addUser('buyer')).user;
    const other = world.addGuild('Other');
    for (const added of [
        entitlement(server, '1', { user_id: buyer.id }),
        entitlement(server, '2', { user_id: guild.ownerId }),
        entitlement(server, '3', { guild_id: guild.id }),
        // the buyer paid for another server
        entitlement(server, '4', { user_id: buyer.id, guild_id: other.id }),
        entitlement(server, '5', { user_id: buyer.id, ends_at: new Date(Date.now() - 1000).toISOString() })
    ]) {
        world.entitlements.record(EntitlementCreate, added);
    }

    const { payload } = discord.interactions.create({
        type: InteractionType.ApplicationCommand,
        user: buyer,
        channel: world.channel(server.general),
        source: undefined,
        data: { name: 'premium' }
    });
    expect(payload).toMatchObject({ entitlements: [{ id: '1' }, { id: '3' }] });
});
