import { test } from '@seedcord/testing';
import { expect, vi } from 'vitest';

// the fs driver would save alice's roll for the next run
vi.mock('unstorage/drivers/fs', () => import('unstorage/drivers/memory'));

test('connects a user who rolled the die once', async ({ guild }) => {
    const alice = guild.member('alice');

    const link = await alice.slash('linked-role', { action: 'connect' });
    const url = link.text.replace('Connect here: ', '');
    const refused = await alice.visit(url);
    expect(await refused.text()).toContain('Use /roll once');

    await alice.slash('roll');
    await alice.visit(url);
    const updated = await alice.slash('linked-role', { action: 'update' });
    expect(updated.text).toBe('Sent your roll count to Discord.');
});
