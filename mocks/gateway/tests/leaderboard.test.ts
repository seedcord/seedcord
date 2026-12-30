import { test } from '@seedcord/testing';
import { expect } from 'vitest';

test('changes the leaderboard page with Next and Prev', async ({ guild }) => {
    const alice = guild.member('alice');
    const board = await alice.slash('leaderboard');
    expect(board.text).toContain('Player 1');

    for (let page = 2; page <= 5; page++) await alice.click(board, 'Next');
    expect(board.text).toContain('Player 23');
    expect(board.text).toContain('Page 5 of 5');
    await expect(alice.click(board, 'Next')).rejects.toThrow('disabled');

    await alice.click(board, 'Prev');
    expect(board.text).toContain('Page 4 of 5');
});
