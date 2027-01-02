import { hrtime } from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

import { waitUntil } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import { ActionRowBuilder, Events } from 'discord.js';
import { describe, expect } from 'vitest';

import { EnterButton } from '../src/components/EnterButton';
import { YesButton } from '../src/components/YesButton';
import { query } from '../src/query';

import type { TestCore, TestGuild, TestMessage } from '@seedcord/testing';
import type { ButtonBuilder, ButtonInteraction, Message, SendableChannels } from 'discord.js';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;

async function queryFor(ms: number): Promise<void> {
    const end = hrtime.bigint() + BigInt(ms) * 1_000_000n; // in nanoseconds. a test doesn't fake this clock
    while (hrtime.bigint() < end) await query('quick');
}

const row = (button: EnterButton | YesButton): ActionRowBuilder<ButtonBuilder> =>
    new ActionRowBuilder<ButtonBuilder>().addComponents(button.component);

function onMessage(core: TestCore, run: (channel: SendableChannels) => Promise<unknown>): void {
    core.bot.client.once(Events.MessageCreate, ({ channel }) => {
        if (channel.isSendable()) waitUntil(run(channel));
    });
}

function onClick(core: TestCore, run: (click: ButtonInteraction) => Promise<unknown>): void {
    core.bot.client.once(Events.InteractionCreate, (click) => {
        if (click.isButton()) waitUntil(run(click));
    });
}

async function openAndClick(guild: TestGuild): Promise<TestMessage> {
    const alice = guild.member('alice');
    await alice.send('hi');
    const panel = guild.general.messages.at(-1);
    if (!panel) throw new TypeError("the bot didn't send a panel");
    await alice.click(panel, 'Yes');
    return panel;
}

describe('an action returns when the handler shows a button and then sleeps', () => {
    test('after deferReply() and editReply()', async ({ guild, core, discord }) => {
        const panel = guild.general.message(guild.bot, { components: [row(new YesButton())] });
        onClick(core, async (click) => {
            await click.deferReply();
            await click.editReply({ content: 'Undo?', components: [row(new EnterButton())] });
            await sleep(MINUTE_MS);
            await click.editReply({ content: 'Done', components: [] });
        });

        const answer = await guild.member('alice').click(panel, 'Yes');

        expect(answer.text).toBe('Undo?');
        await discord.advance('1m');
        expect(answer.text).toBe('Done');
    });

    test('after it edits the button into its own message', async ({ guild, core, discord }) => {
        onMessage(core, async (channel) => {
            const message = await channel.send('Undo?');
            await message.edit({ components: [row(new EnterButton())] });
            await sleep(MINUTE_MS);
            await message.edit({ content: 'Done', components: [] });
        });

        await guild.member('alice').send('hi');

        expect(guild.general.messages.at(-1)?.text).toBe('Undo?');
        await discord.advance('1m');
        expect(guild.general.messages.at(-1)?.text).toBe('Done');
    });

    test('with a countdown on setInterval()', async ({ guild, core, discord }) => {
        onMessage(core, async (channel) => {
            const message = await channel.send({ content: 'Undo?', components: [row(new EnterButton())] });
            await new Promise<void>((resolve) => {
                let secondsLeft = 30;
                const timer = setInterval(() => {
                    secondsLeft -= 1;
                    if (secondsLeft > 0) return;
                    clearInterval(timer);
                    resolve();
                }, SECOND_MS);
            });
            await message.edit({ content: 'Done', components: [] });
        });

        await guild.member('alice').send('hi');

        expect(guild.general.messages.at(-1)?.text).toBe('Undo?');
        await discord.advance('30s');
        expect(guild.general.messages.at(-1)?.text).toBe('Done');
    });
});

describe('an action still waits for the handler', () => {
    test("when people can't use any button that it sent", async ({ guild, core }) => {
        const old = guild.general.message(guild.bot, { components: [row(new YesButton())] });
        onMessage(core, async (channel) => {
            const deleted = await channel.send({ components: [row(new EnterButton())] });
            await deleted.delete();
            const button = new EnterButton();
            button.component.setDisabled();
            await channel.send({ components: [row(button)] });
            await channel.messages.edit(old.id, 'Closed');
            await sleep(SECOND_MS);
            await channel.send('Done');
        });

        await guild.member('alice').send('hi');

        expect(guild.general.messages.at(-1)?.text).toBe('Done');
    });

    test('when it shows a button and then sleeps for less than a second', async ({ guild, core }) => {
        onMessage(core, async (channel) => {
            await channel.send({ components: [row(new EnterButton())] });
            await sleep(600);
            await channel.send('Done');
        });

        await guild.member('alice').send('hi');

        expect(guild.general.messages.at(-1)?.text).toBe('Done');
    });

    test('when it shows a button and then runs a query with a time limit', async ({ guild, core }) => {
        onMessage(core, async (channel) => {
            const message = await channel.send({ content: 'Saving', components: [row(new EnterButton())] });
            const limit = new AbortController();
            // 100 ms because the kit only waits 250 ms for work with a time limit
            await Promise.race([queryFor(100), sleep(MINUTE_MS, undefined, { signal: limit.signal })]);
            limit.abort();
            await message.edit('Saved');
        });

        await guild.member('alice').send('hi');

        expect(guild.general.messages.at(-1)?.text).toBe('Saved');
    });

    test('when it shows a button and then waits for a query', async ({ guild, core }) => {
        onMessage(core, async (channel) => {
            const message = await channel.send({ content: 'Saving', components: [row(new EnterButton())] });
            // 400 ms because send() would return after 250 ms if it didn't wait for the query
            await queryFor(400);
            await message.edit('Saved');
        });

        await guild.member('alice').send('hi');

        expect(guild.general.messages.at(-1)?.text).toBe('Saved');
    });

    test("when it also has an interval that doesn't keep the bot running", async ({ guild, core }) => {
        onMessage(core, async (channel) => {
            const message = await channel.send({ content: 'Saving', components: [row(new EnterButton())] });
            const timer = setInterval(() => undefined, SECOND_MS).unref();
            await queryFor(1.5 * SECOND_MS);
            clearInterval(timer);
            await message.edit('Saved');
        });

        await guild.member('alice').send('hi');

        expect(guild.general.messages.at(-1)?.text).toBe('Saved');
    });

    test('when it posts a button before its first answer', async ({ guild, core }) => {
        const panel = guild.general.message(guild.bot, { components: [row(new YesButton())] });
        onClick(core, async (click) => {
            if (click.channel?.isSendable()) await click.channel.send({ components: [row(new EnterButton())] });
            // 1100 ms because click() would return after a second if it didn't wait for the answer
            await sleep(1100);
            await click.reply('Voted');
        });

        const answer = await guild.member('alice').click(panel, 'Yes');

        expect(answer.text).toBe('Voted');
    });
});

const restarted: Record<string, (done: () => void) => void> = {
    'a timer that restarts itself with refresh()': (done) => {
        let runs = 0;
        const timer = setTimeout(() => {
            runs += 1;
            if (runs === 2) done();
            else timer.refresh();
        }, MINUTE_MS);
    },
    'a timer after unref() and ref()': (done) =>
        void setTimeout(done, 2 * MINUTE_MS)
            .unref()
            .ref()
};

test.for(Object.entries(restarted))('advance() can skip %s', async ([, start], { guild, core, discord }) => {
    onMessage(core, async (channel) => {
        const message = await channel.send({ content: 'Undo?', components: [row(new YesButton())] });
        await new Promise<void>(start);
        await message.edit('Done');
    });
    await guild.member('alice').send('hi');

    await discord.advance('1m');
    expect(guild.general.messages.at(-1)?.text).toBe('Undo?');
    await discord.advance('1m');
    expect(guild.general.messages.at(-1)?.text).toBe('Done');
});

test('an action still waits for the handler after it cleared its timer by number', async ({ guild, core }) => {
    onMessage(core, async (channel) => {
        const message = await channel.send({ content: 'Saving', components: [row(new YesButton())] });
        clearTimeout(Number(setTimeout(() => undefined, MINUTE_MS)));
        await queryFor(400);
        await message.edit('Saved');
    });

    await guild.member('alice').send('hi');

    expect(guild.general.messages.at(-1)?.text).toBe('Saved');
});

test('a click can cancel the wait with clearTimeout()', async ({ guild, core, discord }) => {
    let timer: NodeJS.Timeout | undefined;
    onMessage(core, async (channel) => {
        const message = await channel.send({ content: 'Undo?', components: [row(new YesButton())] });
        await new Promise((resolve) => {
            timer = setTimeout(resolve, MINUTE_MS);
        });
        await message.edit('Done');
    });
    onClick(core, async (click) => {
        clearTimeout(timer);
        await click.update({ content: 'Cancelled', components: [] });
    });

    const panel = await openAndClick(guild);
    await discord.advance('1m');

    expect(panel.text).toBe('Cancelled');
});

test('a test waits for the code that runs after an aborted sleep', async ({ guild, core, discord }) => {
    const undo = new AbortController();
    onMessage(core, async (channel) => {
        const message = await channel.send({ content: 'Undo?', components: [row(new YesButton())] });
        // both queries take longer than the kit's LOOSE_WORK_MS, otherwise the test would pass if the kit stopped
        // waiting too early
        await sleep(MINUTE_MS, undefined, { signal: undo.signal }).catch(() => queryFor(1200));
        await message.edit('Cancelled');
        await sleep(MINUTE_MS);
        await queryFor(1200);
        await message.edit('Closed');
    });
    onClick(core, async (click) => {
        undo.abort();
        await click.deferUpdate();
    });

    const panel = await openAndClick(guild);
    expect(panel.text).toBe('Cancelled');

    await discord.advance('1m');
    expect(panel.text).toBe('Closed');
});

test('a test can end while a handler waits for a click and updates its message on an interval', async ({
    guild,
    core,
    discord
}) => {
    onMessage(core, async (channel) => {
        const message = await channel.send({ content: 'Online', components: [row(new EnterButton())] });
        let minutes = 0;
        setInterval(() => {
            minutes += 1;
            void message.edit(`Online for ${String(minutes)}m`);
        }, MINUTE_MS);
        await message.awaitMessageComponent();
    });

    await guild.member('alice').send('hi');
    await discord.advance('2m');

    expect(guild.general.messages.at(-1)?.text).toBe('Online for 2m');
});

test('a test can end while a handler updates its message every minute', async ({ guild, core, discord }) => {
    const update = async (message: Message): Promise<void> => {
        for (let minutes = 1; ; minutes += 1) {
            await sleep(MINUTE_MS);
            await message.edit(`Online for ${String(minutes)}m`);
        }
    };
    onMessage(core, async (channel) =>
        update(await channel.send({ content: 'Online', components: [row(new EnterButton())] }))
    );

    await guild.member('alice').send('hi');
    await discord.advance('2m');

    expect(guild.general.messages.at(-1)?.text).toBe('Online for 2m');
});
