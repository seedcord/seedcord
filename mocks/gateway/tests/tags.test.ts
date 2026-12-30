import { test } from '@seedcord/testing';
import { expect } from 'vitest';

test('posts a tag that someone else saved', async ({ guild }) => {
    await guild.member('alice').slash('tag-save', { name: 'Rules', text: 'Be kind.' });
    const bob = guild.member('bob');

    expect(await bob.autocomplete('tag', 'name', 'ru')).toEqual([{ name: 'rules', value: 'rules' }]);
    const tag = await bob.slash('tag', { name: 'rules' });
    expect(tag.text).toBe('Be kind.');

    const missing = await bob.slash('tag', { name: 'faq' });
    expect(missing.text).toBe("There isn't a tag called faq.");
});
