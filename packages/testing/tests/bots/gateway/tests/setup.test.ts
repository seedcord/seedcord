import { setTimeout } from 'node:timers/promises';

import { SeedcordErrorCode } from '@seedcord/gateway';
import { test } from '@seedcord/testing';
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
    ContainerBuilder,
    Events,
    MenuActionItemBuilder,
    MenuActionItemStyle,
    OverflowMenuBuilder,
    Routes,
    UserSelectMenuBuilder
} from 'discord.js';
import { expect } from 'vitest';

import { setupError } from './setupError';

import type { TestGuild, TestMessage } from '@seedcord/testing';

function panelWith(guild: TestGuild, ...buttons: ButtonBuilder[]): TestMessage {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
    return guild.general.message(guild.bot, { components: [row] });
}

const button = (label: string, id: string): ButtonBuilder =>
    new ButtonBuilder().setLabel(label).setCustomId(id).setStyle(ButtonStyle.Primary);

test('a click without a handler is an error', async ({ guild, discord }) => {
    await guild.member('alice').click(panelWith(guild, button('Old button', 'old')), 'Old button');
    discord.expectError(/button with the custom id old.*ignoreCustomIds/);
});

test('a test can read the buttons of a message', ({ guild }) => {
    const docs = new ButtonBuilder().setLabel('Docs').setURL('https://seedcord.org').setStyle(ButtonStyle.Link);
    const type = ComponentType.Button;
    expect(panelWith(guild, button('Back', 'back').setDisabled(true), docs).components).toMatchObject([
        { type, label: 'Back', customId: 'back', url: undefined, disabled: true, data: { style: ButtonStyle.Primary } },
        { type, label: 'Docs', customId: undefined, url: 'https://seedcord.org', disabled: false }
    ]);
});

test('click() also works on an item in an overflow menu', async ({ guild, discord }) => {
    const archive = new MenuActionItemBuilder().setLabel('Archive').setCustomId('archive');
    const rules = new MenuActionItemBuilder()
        .setLabel('Rules')
        .setStyle(MenuActionItemStyle.Link)
        .setURL('https://seedcord.org');
    const menu = new OverflowMenuBuilder().addGroups((group) => group.addComponents(archive, rules));
    const row = new ActionRowBuilder<OverflowMenuBuilder>().addComponents(menu);
    const panel = guild.general.message(guild.bot, { components: [row] });
    const type = ComponentType.MenuActionItem;
    expect(panel.components).toMatchObject([
        { type, label: 'Archive', customId: 'archive', url: undefined },
        { type, label: 'Rules', customId: undefined, url: 'https://seedcord.org' }
    ]);

    const alice = guild.member('alice');
    await expect(alice.click(panel, 'Rules')).rejects.toThrow('visit(url)');
    await alice.click(panel, 'Archive');
    discord.expectError('menu action item with the custom id archive');
});

test('a message from before the bot started can have a container', ({ guild }) => {
    const panel = new ContainerBuilder().addTextDisplayComponents((text) => text.setContent('Open a ticket'));
    expect(guild.general.message(guild.bot, { components: [panel] }).text).toBe('Open a ticket');
});

test('click() on a select menu shows that select() is for those', async ({ guild }) => {
    const menu = new UserSelectMenuBuilder().setCustomId('pick').setPlaceholder('Pick someone');
    const row = new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(menu);
    const panel = guild.general.message(guild.bot, { components: [row] });
    const alice = guild.member('alice');
    await expect(alice.click(panel, 'Pick someone')).rejects.toThrow('Use select()');
    await expect(alice.select(panel, 'Pick someone', ['bob'])).rejects.toThrow("the test picked 'bob'");
});

test('a handler that never runs because of a missing intent is an error', async ({ guild, core, discord }) => {
    core.bot.client.on(Events.MessageReactionAdd, () => undefined);
    const alice = guild.member('alice');
    const note = await alice.send('hello');
    await alice.react(note, '👍');
    await alice.react(note, '🎉');

    const { message } = discord.expectError(SeedcordErrorCode.TestingSetupInvalid);
    expect(message).toMatch(/messageReactionAdd.*GuildMessageReactions.* or .*DirectMessageReactions/);
});

test('the error for two buttons that match shows how to pick one', async ({ guild }) => {
    const panel = panelWith(guild, button('Close', 'close:1'), button('Close', 'close:2'));
    await expect(guild.member('alice').click(panel, 'Close')).rejects.toThrow(/"close:1".*"close:2".*encode\(\)/);
});

test("a test can't read messages while the bot still handles a new channel", async ({ guild, core, discord }) => {
    expect(core.bot.client.isReady()).toBe(true);
    discord.route('POST', Routes.channelMessages(':channel'), async ({ next }) => {
        await setTimeout(200);
        return next();
    });
    const ticket = guild.channel('ticket-1');
    expect(() => ticket.messages).toThrow(setupError('await discord.advance(0)'));
    expect(() => guild.general.threads).toThrow(setupError('await discord.advance(0)'));
    await setTimeout(50);
    expect(() => ticket.messages).toThrow(setupError('await discord.advance(0)'));

    await discord.advance(200);
    expect(ticket.messages.map(({ text }) => text)).toEqual(['Read the rules']);
    expect(guild.general.messages).toEqual([]);
});

test("the bot doesn't keep a permission that @everyone no longer has", ({ guild }) => {
    guild.everyone.revoke('SendMessages');
    expect(guild.bot.can('SendMessages')).toBe(false);
});
