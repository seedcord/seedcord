import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import { PollVote } from '../src/components/YesButton';

test('a command that opens a collector can keep working after it', async ({ guild }) => {
    const poll = await guild.member('alice').slash('poll', { question: 'Tea?' });

    const [note] = poll.followUps;
    expect(note?.text).toBe('You have a minute.');
    const rules = await fetch(note?.data.attachments[0]?.url ?? '');
    expect(await rules.text()).toBe('One vote each.');
});

test("click() returns the collector's answer", async ({ guild }) => {
    const alice = guild.member('alice');
    const answer = await alice.click(await alice.slash('poll', { question: 'Tea?' }), PollVote);
    expect(answer.text).toBe('Counted.');
});

// two tests because discord.js only reads setTimeout when it loads
test.for(['one test', 'the next test'])('a collector runs out of time in %s', async (_name, { guild, discord }) => {
    const poll = await guild.member('alice').slash('poll', { question: 'Tea?' });
    await discord.advance(60 * 1000);
    expect(poll.text).toContain('Voting is over.');
});
