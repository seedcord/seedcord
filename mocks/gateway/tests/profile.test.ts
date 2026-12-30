import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import type { TestReply } from '@seedcord/testing';

test('refuses a third profile lookup within a minute', async ({ guild, discord }) => {
    const alice = guild.member('alice');
    const bob = guild.member('bob');
    const viewBob = (): Promise<TestReply> => alice.contextMenu('View Profile', bob);

    await viewBob();
    const second = await viewBob();
    expect(second.text).toContain("bob's profile");

    const refused = await viewBob();
    expect(refused.text).toContain('Slow down.');

    await discord.advance('1m');
    const later = await viewBob();
    expect(later.text).toContain("bob's profile");
});
