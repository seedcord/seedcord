import { WebhookEvents } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { EntitlementType, Events } from 'discord.js';
import { expect } from 'vitest';

import type { TestUser } from '@seedcord/testing';
import type { APIEntitlement } from 'discord-api-types/v10';

const DAY = 24 * 60 * 60 * 1000;

function purchase({ id }: TestUser): APIEntitlement {
    return {
        id: '1100000000000000001',
        sku_id: '1100000000000000002',
        application_id: '1100000000000000003',
        user_id: id,
        type: EntitlementType.ApplicationSubscription,
        deleted: false,
        starts_at: new Date().toISOString(),
        ends_at: new Date(Date.now() + DAY).toISOString()
    };
}

test("a command's interaction includes the person's entitlement until the entitlement ends", async ({
    guild,
    discord,
    core
}) => {
    const alice = guild.member('alice', { permissions: ['BanMembers'] });
    const bob = guild.member('bob', { permissions: ['BanMembers'] });
    const paid: [string, number][] = [];
    core.bot.client.on(Events.InteractionCreate, ({ user, entitlements }) => {
        paid.push([user.username, entitlements.size]);
    });

    await discord.dispatch('ENTITLEMENT_CREATE', purchase(alice));
    for (const member of [alice, bob]) await member.slash('ban', { target: guild.bot });
    await discord.advance(2 * DAY);
    await alice.slash('ban', { target: guild.bot });

    expect(paid).toEqual([
        ['alice', 1],
        ['bob', 0],
        ['alice', 0]
    ]);
});

test('sending an entitlement with webhookEvent() is an error', async ({ guild, discord }) => {
    const sent = discord.webhookEvent(WebhookEvents.EntitlementCreate, purchase(guild.owner));
    await expect(sent).rejects.toThrow("discord.dispatch('ENTITLEMENT_CREATE', data)");
});
