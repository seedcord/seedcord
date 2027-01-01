import {
    AllowedMentionsTypes,
    ApplicationCommandType,
    ApplicationIntegrationType,
    ComponentType,
    GatewayDispatchEvents,
    InteractionResponseType,
    InteractionType,
    MessageFlags,
    PermissionFlagsBits,
    RESTJSONErrorCodes,
    TextInputStyle
} from 'discord-api-types/v10';
import { describe, expect, test } from 'vitest';

import { DeployedCommand } from '#src/actors/DeployedCommand';
import { sentMessages, settleAnswer } from '#src/discord/answers';

import { FakeServer } from './fakeDiscord';

import type { Interaction } from '#src/discord/Interactions';

class RunningCommand {
    private readonly callback: string;
    private readonly webhook: string;
    private readonly interaction: Interaction;

    constructor(
        private readonly server: FakeServer,
        user = server.world.user(server.guild.ownerId),
        channelId = server.general
    ) {
        const { discord, world } = server;
        const { interaction } = discord.interactions.create({
            type: InteractionType.ApplicationCommand,
            user,
            channel: world.channel(channelId),
            source: undefined,
            data: { name: 'close' }
        });
        this.interaction = interaction;
        this.callback = `/interactions/${interaction.id}/${interaction.token}/callback`;
        this.webhook = `/webhooks/${world.applicationId}/${interaction.token}`;
    }

    public async openModal(input: object): Promise<unknown> {
        const label = { type: ComponentType.Label, label: 'a', component: input };
        await this.answer(Modal, { custom_id: 'a', title: 'a', components: [label] });
        return this.interaction.answer;
    }

    public answer(type: InteractionResponseType, data?: object): ReturnType<FakeServer['call']> {
        return this.server.call('POST', this.callback, { type, data });
    }

    public edit(body: object): ReturnType<FakeServer['call']> {
        return this.server.call('PATCH', `${this.webhook}/messages/@original`, body);
    }

    public followUp(body: object): ReturnType<FakeServer['call']> {
        return this.server.call('POST', this.webhook, body);
    }

    public original(): Promise<unknown> {
        return this.server.read(`${this.webhook}/messages/@original`);
    }
}

const { ChannelMessageWithSource, DeferredChannelMessageWithSource, Modal } = InteractionResponseType;
const { GuildInstall, UserInstall } = ApplicationIntegrationType;

// https://docs.discord.com/developers/interactions/receiving-and-responding#interaction-object-authorizing-integration-owners-object
test('an interaction lists the server and the account that the app is installed on', () => {
    const { discord, world, guild } = new FakeServer();
    const member = world.addMember(guild, world.addUser('member')).user;
    const stranger = world.addUser('stranger');
    world.installs.add(stranger.id);
    const ownersFor = (user: typeof stranger): object =>
        discord.interactions.create({
            type: InteractionType.ApplicationCommand,
            user,
            channel: world.dmWith(user),
            source: undefined,
            data: { name: 'close' }
        }).interaction.owners;

    expect(ownersFor(member)).toEqual({ [GuildInstall]: '0' });
    expect(ownersFor(stranger)).toEqual({ [UserInstall]: stranger.id });
    world.installs.add(member.id);
    expect(ownersFor(member)).toEqual({ [GuildInstall]: '0', [UserInstall]: member.id });
});

describe('in a server without the bot', () => {
    const newServer = (): FakeServer => {
        const server = new FakeServer();
        server.world.removeMember(server.guild, server.world.member(server.guild, server.world.bot.id));
        return server;
    };

    // https://docs.discord.com/developers/interactions/receiving-and-responding#create-followup-message
    test('the bot can only send 5 follow-ups', async () => {
        const command = new RunningCommand(newServer());
        await command.answer(ChannelMessageWithSource, { content: 'page 0' });
        for (let page = 1; page <= 5; page += 1) {
            await expect(command.followUp({ content: `page ${page}` })).resolves.toMatchObject({ status: 200 });
        }
        await expect(command.followUp({ content: 'page 6' })).resolves.toMatchObject({
            code: RESTJSONErrorCodes.ThisInteractionHasHitTheMaximumNumberOfFollowUpMessages
        });
    });

    // https://docs.discord.com/developers/topics/permissions#permissions-bitwise-permission-flags
    test('only the person sees the reply when they lack UseExternalApps', async () => {
        const server = newServer();
        const member = server.world.addMember(server.guild, server.world.addUser('member')).user;
        const everyone = server.world.role(server.guild, server.guild.id);
        const command = new RunningCommand(server, member);
        await command.answer(ChannelMessageWithSource, { content: 'hi' });
        await expect(command.original()).resolves.toMatchObject({ flags: 0 });

        everyone.permissions = String(BigInt(everyone.permissions) & ~PermissionFlagsBits.UseExternalApps);
        const hidden = new RunningCommand(server, member);
        await hidden.answer(ChannelMessageWithSource, { content: 'hi' });
        await expect(hidden.original()).resolves.toMatchObject({ flags: MessageFlags.Ephemeral });
    });
});

test('the bot cannot reply in a channel that it just deleted', async () => {
    const server = new FakeServer();
    server.grant('ManageChannels');
    const command = new RunningCommand(server);
    await server.call('DELETE', `/channels/${server.general}`);
    await expect(command.answer(ChannelMessageWithSource, { content: 'Closed.' })).resolves.toMatchObject({
        code: RESTJSONErrorCodes.UnknownChannel
    });
});

// https://docs.discord.com/developers/resources/message#allowed-mentions-object
test('a reply only pings people unless the bot allows more', async () => {
    const server = new FakeServer();
    server.grant('MentionEveryone');
    const role = server.world.addRole(server.guild, { name: 'staff', permissions: 0n });
    const content = `@everyone <@&${role.id}> <@${server.guild.ownerId}>`;
    const people = { mention_everyone: false, mention_roles: [], mentions: [{ id: server.guild.ownerId }] };
    const command = new RunningCommand(server);

    await command.answer(ChannelMessageWithSource, { content });
    await expect(command.original()).resolves.toMatchObject(people);

    const parse = Object.values(AllowedMentionsTypes);
    await command.edit({ content, allowed_mentions: { parse } });
    await expect(command.original()).resolves.toMatchObject({ mention_everyone: true, mention_roles: [role.id] });
    await command.edit({ content });
    await expect(command.original()).resolves.toMatchObject(people);
});

describe('a public reply that the bot deferred', () => {
    test('is a message in the channel before it has any text', async () => {
        const server = new FakeServer();
        const events: string[] = [];
        server.world.onEvent((event) => events.push(event));
        const command = new RunningCommand(server);

        await command.answer(DeferredChannelMessageWithSource);
        await expect(command.original()).resolves.toMatchObject({ content: '', flags: MessageFlags.Loading });
        await server.call('POST', `/channels/${server.general}/messages`, { content: 'second' });
        await command.edit({ content: 'first' });

        await expect(command.original()).resolves.toMatchObject({ content: 'first', flags: 0 });
        const { MessageCreate, MessageUpdate } = GatewayDispatchEvents;
        expect(events).toEqual([MessageCreate, MessageCreate, MessageUpdate]);
        const texts = server.world.messagesIn(server.world.channel(server.general)).map(({ data }) => data.content);
        expect(texts).toEqual(['first', 'second']);
    });

    test("can't be edited after the bot purged the channel", async () => {
        const server = new FakeServer();
        server.grant('ManageMessages');
        const command = new RunningCommand(server);
        await command.answer(DeferredChannelMessageWithSource);

        const messages = `/channels/${server.general}/messages`;
        await server.call('POST', messages, { content: 'a' });
        await server.call('POST', `${messages}/bulk-delete`, { messages: await server.idsAt(messages) });

        await expect(command.edit({ content: 'Deleted 2 messages' })).resolves.toMatchObject({
            code: RESTJSONErrorCodes.UnknownMessage
        });
    });

    test('is still public when the bot fills it with an ephemeral follow-up', async () => {
        const server = new FakeServer();
        const command = new RunningCommand(server);
        await command.answer(DeferredChannelMessageWithSource);
        await command.followUp({ content: 'a', flags: MessageFlags.Ephemeral });
        await expect(command.original()).resolves.toMatchObject({ content: 'a', flags: 0 });
    });
});

describe('a click on a message that the bot then deletes', () => {
    type Step = 'defer' | 'editMessage' | 'editReply';
    const textsAfter = async (...steps: Step[]): Promise<string[]> => {
        const server = new FakeServer();
        const { discord, general, world } = server;
        const messages = `/channels/${general}/messages`;
        const { id } = await server.call('POST', messages, { content: 'Close this ticket?' });
        const { interaction } = discord.interactions.create({
            type: InteractionType.MessageComponent,
            user: world.user(server.guild.ownerId),
            channel: world.channel(general),
            source: world.messages.get(id),
            data: { custom_id: 'close', component_type: ComponentType.Button }
        });
        const callback = `/interactions/${interaction.id}/${interaction.token}/callback`;
        const webhook = `/webhooks/${world.applicationId}/${interaction.token}/messages/@original`;
        const edit = { content: 'Closing' };
        const send: Record<Step, () => ReturnType<FakeServer['call']>> = {
            defer: () => server.call('POST', callback, { type: InteractionResponseType.DeferredMessageUpdate }),
            editMessage: () => server.call('PATCH', `${messages}/${id}`, edit),
            editReply: () => server.call('PATCH', webhook, edit)
        };
        for (const step of steps) {
            const { status } = await send[step]();
            expect(status, step).toBeLessThan(300);
        }
        await server.call('DELETE', `${messages}/${id}`);
        settleAnswer(world, interaction);
        return sentMessages(interaction).map(({ data }) => data.content);
    };

    test('has the message if the bot edited it first', async () => {
        await expect(textsAfter('defer', 'editReply')).resolves.toEqual(['Closing']);
        await expect(textsAfter('defer', 'editMessage')).resolves.toEqual(['Closing']);
        await expect(textsAfter('editMessage', 'defer')).resolves.toEqual(['Closing']);
    });

    test("doesn't have a message otherwise", async () => {
        await expect(textsAfter('defer')).resolves.toEqual([]);
    });
});

test("a server's own command replaces a global command with the same name", async () => {
    const server = new FakeServer();
    const { general, guild, world } = server;
    const body = { name: 'ban', description: 'a', type: ApplicationCommandType.ChatInput };
    await server.call('POST', `/applications/${world.applicationId}/commands`, body);
    await server.call('POST', `/applications/${world.applicationId}/guilds/${guild.id}/commands`, body);

    expect(DeployedCommand.slash(world, world.channel(general), 'ban').command.guild_id).toBe(guild.id);
});

test("an ephemeral reply doesn't open an archived thread or count as a message in it", async () => {
    const server = new FakeServer();
    const { id } = await server.call('POST', `/channels/${server.general}/threads`, { name: 'a', type: 11 });
    await server.call('PATCH', `/channels/${id}`, { archived: true });
    const before = await server.read(`/channels/${id}`);

    const command = new RunningCommand(server, undefined, id);
    await command.answer(ChannelMessageWithSource, { content: 'a', flags: MessageFlags.Ephemeral });
    await expect(server.read(`/channels/${id}`)).resolves.toEqual(before);
});

test("a message can't reply to an ephemeral one", async () => {
    const server = new FakeServer();
    const command = new RunningCommand(server);
    await command.answer(ChannelMessageWithSource, { content: 'secret', flags: MessageFlags.Ephemeral });
    // justified: the route returns a message
    const { id } = (await command.original()) as { id: string };
    const reply = { content: 'a', message_reference: { message_id: id } };
    await expect(server.call('POST', `/channels/${server.general}/messages`, reply)).resolves.toMatchObject({
        code: RESTJSONErrorCodes.InvalidFormBodyOrContentType
    });
});

test('the bot can deploy one entry point command for its Activity', async () => {
    const server = new FakeServer();
    const deploy = (name: string): ReturnType<FakeServer['call']> =>
        server.call('POST', `/applications/${server.world.applicationId}/commands`, {
            type: ApplicationCommandType.PrimaryEntryPoint,
            name,
            description: 'Start playing'
        });
    await expect(deploy('launch')).resolves.toMatchObject({ status: 201 });
    await expect(deploy('play')).resolves.toMatchObject({
        code: RESTJSONErrorCodes.MaximumNumberOfApplicationCommandsReached
    });
});

test('a reply can have a select menu with null fields', async () => {
    const menu = { type: ComponentType.UserSelect, custom_id: 'a', default_values: null };
    const components = [{ type: ComponentType.ActionRow, components: [menu] }];
    const command = new RunningCommand(new FakeServer());
    await expect(command.answer(ChannelMessageWithSource, { components })).resolves.toMatchObject({ status: 204 });
    await expect(command.followUp({ components })).resolves.toMatchObject({ status: 200 });
});

test('a modal input with null fields is the same as one without them', async () => {
    const text = { type: ComponentType.TextInput, custom_id: 'a', style: TextInputStyle.Short };
    const menu = {
        type: ComponentType.StringSelect,
        custom_id: 'a',
        options: [{ label: 'a', value: 'a', default: true }]
    };
    const users = { type: ComponentType.UserSelect, custom_id: 'a' };
    for (const [withNull, without] of [
        [{ ...text, required: null, min_length: null, max_length: null, value: null }, text],
        [{ ...menu, required: null, max_values: null }, menu],
        [{ ...users, default_values: null }, users]
    ] as const) {
        const expected = await new RunningCommand(new FakeServer()).openModal(without);
        expect(expected).toMatchObject({ kind: 'modal' });
        await expect(new RunningCommand(new FakeServer()).openModal(withNull)).resolves.toEqual(expected);
    }
});

test('a select menu that someone can leave empty in a modal has to be optional', async () => {
    const server = new FakeServer();
    const open = (required?: boolean): ReturnType<FakeServer['call']> => {
        const menu = { type: ComponentType.UserSelect, custom_id: 'a', min_values: 0, required };
        return new RunningCommand(server).answer(Modal, {
            custom_id: 'a',
            title: 'a',
            components: [{ type: ComponentType.Label, label: 'a', component: menu }]
        });
    };
    await expect(open()).resolves.toMatchObject({ code: RESTJSONErrorCodes.InvalidFormBodyOrContentType });
    await expect(open(false)).resolves.toMatchObject({ status: 204 });
});
