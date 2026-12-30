import { test } from '@seedcord/testing';
import { expect } from 'vitest';

test('keeps the total when the Worker restarts', async ({ guild, discord }) => {
    const alice = guild.member('alice');
    const short = await alice.slash('ping', { detailed: false });
    expect(short.text).not.toContain('Pings');

    const before = await alice.slash('ping', { detailed: true });
    expect(before.text).toContain('Pings on this isolate **2**');
    expect(before.text).toContain('Pings across every isolate **2**');

    await discord.restart();

    const after = await alice.slash('ping', { detailed: true });
    expect(after.text).toContain('Pings on this isolate **1**');
    expect(after.text).toContain('Pings across every isolate **3**');
});
