import { WebhookEvents } from '@seedcord/http';
import { test } from '@seedcord/testing';
import { EntitlementType, Routes } from 'discord-api-types/v10';
import { expect } from 'vitest';

import type { APIEntitlement } from 'discord-api-types/v10';

test('a person can read a message that Discord hides from the bot', async ({ guild, core }) => {
    const alice = guild.member('alice');
    const { id } = await alice.send('secret');
    const path = Routes.channelMessage(guild.general.id, id);

    expect(await core.rest.get(path)).toMatchObject({ content: '' });
    expect(await alice.rest.get(path)).toMatchObject({ content: 'secret' });
});

test('the bot can list what a person bought', async ({ guild, core, discord }) => {
    const purchase: APIEntitlement = {
        id: '1100000000000000001',
        sku_id: '1100000000000000002',
        application_id: guild.bot.id,
        user_id: guild.member('alice').id,
        type: EntitlementType.ApplicationSubscription,
        deleted: false,
        starts_at: null,
        ends_at: null
    };
    await discord.webhookEvent(WebhookEvents.EntitlementCreate, purchase);
    expect(await core.rest.get(Routes.entitlements(purchase.application_id))).toEqual([purchase]);
});
