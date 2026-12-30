import { test } from '@seedcord/testing';
import { expect } from 'vitest';

import { AppealForm, AppealRow, OpenAppeal } from '../src/components/AppealForm';

import type { TestReply } from '@seedcord/testing';

test('sends an appeal through the button and the form', async ({ guild }) => {
    const alice = guild.member('alice');

    const answer = await alice.slash('appeal');
    expect(answer.ephemeral).toBe(true);

    const form = await alice.click(answer, OpenAppeal);
    const receipt = await alice.submit(form, { Reason: 'It was my brother' });

    expect(receipt.text).toMatch(/^<:confirm:\d+> Appeal 1 sent: It was my brother$/);
});

test('opens the form from a button that the bot posted before the test', async ({ guild }) => {
    const panel = guild.general.message(guild.bot, { components: [new AppealRow(3).component] });

    const form = await guild.member('alice').click(panel, OpenAppeal);

    expect(form.modal.title).toBe('Appeal');
});

test('opens the form after the bot restarts', async ({ guild, discord, core }) => {
    const alice = guild.member('alice');
    const answer = await alice.slash('appeal');

    expect(await discord.restart()).not.toBe(core);
    const form = await alice.click(answer, OpenAppeal);

    expect(form.modal.title).toBe('Appeal');
});

test('keeps the form open when the reason is too short', async ({ guild }) => {
    const alice = guild.member('alice');
    const form = await alice.click(await alice.slash('appeal'), 'Write appeal');

    await expect(alice.submit(form, { Reason: 'no' })).rejects.toThrow('at least 5');
    // Discord counts four characters here
    await expect(alice.submit(form, { Reason: '😀😀😀😀' })).rejects.toThrow('at least 5');
});

test('lists the labels in the form when a field has another name', async ({ guild }) => {
    const alice = guild.member('alice');
    const form = await alice.click(await alice.slash('appeal'), OpenAppeal);

    await expect(alice.submit(form, { Why: 'It was my brother' })).rejects.toThrow('It has "Reason"');
});

test("submit() with the modal's class is an error that shows what to pass", async ({ guild }) => {
    const alice = guild.member('alice');
    const form = await alice.click(await alice.slash('appeal'), OpenAppeal);

    // justified: the type rejects a class here
    const submitting = alice.submit(form, AppealForm as never);
    await expect(submitting).rejects.toThrow("submit(reply, { reason: 'spam' })");
});

test("two answers aren't equal when they open different forms", async ({ guild }) => {
    const alice = guild.member('alice');
    const open = (attempt: number): Promise<TestReply> => {
        const panel = guild.general.message(guild.bot, { components: [new AppealRow(attempt).component] });
        return alice.click(panel, OpenAppeal);
    };
    const first = await open(1);

    expect(await open(1)).toEqual(first);
    expect(await open(2)).not.toEqual(first);
});
