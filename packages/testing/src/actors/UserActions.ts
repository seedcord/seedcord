import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError, SeedcordTypeError } from '@seedcord/errors/internal';
import { ApplicationCommandType, InteractionType, MessageReferenceType, Routes } from 'discord-api-types/v10';
import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';

import { outcomeOf, settleAnswer } from '#src/discord/answers';
import { isForum } from '#src/discord/channelRules';
import { emojiKey } from '#src/discord/emojis';
import { notInPrivateThread, threadBlocks } from '#src/discord/threadRules';
import { setupProblem } from '#src/setupProblem';
import { wrongValue } from '#src/wrongValue';

import { DeployedCommand } from './DeployedCommand';
import { describeAnswer } from './describeAnswer';
import { emojiText } from './emojiText';
import { describe, findButton, findMenu } from './findComponent';
import { optionValue } from './optionValue';
import { pickedValues } from './pickedValues';
import { refusedError } from './requireAccepted';
import { requireChannel } from './requireChannel';
import { requireMember } from './requireMember';
import { Resolved } from './Resolved';
import { submittedModal } from './submittedModal';
import { TestMessage } from './TestMessage';
import { TestReply } from './TestReply';
import { TestUser } from './TestUser';
import { wrongArgument } from './wrongArgument';

import type { Outcome } from '#src/discord/answers';
import type { UserCall } from '#src/discord/Discord';
import type { Choice, Interaction, NewInteraction } from '#src/discord/Interactions';
import type { ChannelState, MessageState } from '#src/discord/state';
import type { TestSession } from '#src/session/TestSession';
import type { SlashOptionValue } from './commandTypes';
import type { EmojiInput } from './emojiText';
import type { ComponentTarget } from './findComponent';
import type { SelectValue } from './pickedValues';
import type { ModalFieldValues } from './submittedModal';
import type { TestChannel } from './TestChannel';
import type { Views } from './Views';
import type { APIUser } from 'discord-api-types/v10';
import type { Except } from 'type-fest';

export type OptionInputs = Readonly<Record<string, SlashOptionValue | undefined>>;

export interface SendOptions {
    /** Files to attach. */
    readonly files?: readonly File[];
    /** The message to reply to. */
    readonly replyTo?: TestMessage;
}

export interface PostOptions extends Pick<SendOptions, 'files'> {
    /** The names of the forum's tags to put on the post. */
    readonly tags?: readonly string[];
}

export class UserActions {
    private readonly session: TestSession;

    constructor(
        private readonly views: Views,
        private readonly user: APIUser,
        // asked for each time because a member's default channel changes when someone deletes it
        private readonly currentChannel: () => ChannelState
    ) {
        this.session = views.session;
    }

    private get channel(): ChannelState {
        return this.currentChannel();
    }

    public async slash(route: string, inputs: OptionInputs = {}): Promise<TestReply> {
        await this.enter(this.channel);
        const found = this.visible(DeployedCommand.slash(this.session.world, this.channel, route));
        const resolved = await this.resolveFiles(Object.values(inputs));
        const options = found.nest(this.optionsOf(found, inputs, resolved));
        const missing = found.options.find(({ name, required }) => required === true && inputs[name] === undefined);
        if (missing) throw invalidOption(route, missing.name, "It's required, and the test didn't pass it.");

        return this.reply(`/${route.replaceAll('/', ' ')}`, {
            type: InteractionType.ApplicationCommand,
            command: found.command.body,
            data: { ...commandData(found), options, ...resolved.field() }
        });
    }

    public async autocomplete(
        route: string,
        focused: string,
        text: string,
        inputs: OptionInputs = {}
    ): Promise<readonly Choice[]> {
        if (typeof focused !== 'string') {
            throw wrongArgument('second', 'the name of the option that the person types in', focused);
        }
        await this.enter(this.channel);
        const found = this.visible(DeployedCommand.slash(this.session.world, this.channel, route));
        const option = found.options.find(({ name }) => name === focused);
        if (!option) throw invalidOption(route, focused, "The command doesn't have that option.");
        if (!('autocomplete' in option) || !option.autocomplete) {
            throw invalidOption(route, focused, "The option doesn't have autocomplete.");
        }

        const resolved = await this.resolveFiles(Object.values(inputs));
        const filled = this.optionsOf(found, { ...inputs, [focused]: undefined }, resolved);
        // Discord sends the typed text as a string, even for a number option
        const typing = { type: option.type, name: focused, value: text, focused: true };
        const { answer } = await this.interact(`typing "${text}" in ${focused} of /${route.replaceAll('/', ' ')}`, {
            type: InteractionType.ApplicationCommandAutocomplete,
            command: found.command.body,
            data: { ...commandData(found), options: found.nest([...filled, typing]), ...resolved.field() }
        });
        return answer.kind === 'choices' ? answer.choices : [];
    }

    public async contextMenu(name: string, target: TestUser | TestMessage): Promise<TestReply> {
        const message = target instanceof TestMessage ? await this.reach(target) : undefined;
        if (!message && !(target instanceof TestUser)) throw wrongArgument('second', 'a member or a message', target);
        const commandType = message ? ApplicationCommandType.Message : ApplicationCommandType.User;
        const channel = message ? this.session.world.channel(message.data.channel_id) : this.channel;
        if (!message) await this.enter(channel);
        const found = this.visible(DeployedCommand.menu(this.session.world, channel, commandType, name), channel);
        const resolved = this.resolve(channel);
        return this.reply(`"${name}"`, {
            type: InteractionType.ApplicationCommand,
            command: found.command.body,
            channel,
            data: { ...commandData(found), target_id: resolved.add(target), ...resolved.field() }
        });
    }

    public async click(on: TestMessage, target: ComponentTarget): Promise<TestReply> {
        const source = await this.reach(on);
        const button = findButton(source, target);
        return this.reply(`clicking ${describe(button)}`, {
            type: InteractionType.MessageComponent,
            source,
            data: { custom_id: button.custom_id, component_type: button.type, id: button.id }
        });
    }

    public async select(on: TestMessage, target: ComponentTarget, picked: readonly SelectValue[]): Promise<TestReply> {
        const source = await this.reach(on);
        const menu = findMenu(source, target);
        const resolved = this.resolve(this.session.world.channel(source.data.channel_id));
        const values = pickedValues(menu, describe(menu), picked, resolved);
        return this.reply(`picking in ${describe(menu)}`, {
            type: InteractionType.MessageComponent,
            source,
            data: { custom_id: menu.custom_id, component_type: menu.type, id: menu.id, values, ...resolved.field() }
        });
    }

    public async submit(on: TestReply, fields: ModalFieldValues): Promise<TestReply> {
        if (!(on instanceof TestReply))
            throw wrongArgument('first', 'the reply that opened the modal, like submit(reply, fields)', on);
        // otherwise a modal class would submit an empty form
        if (!isPlainObject(fields)) {
            throw wrongArgument('second', "what they fill in, like submit(reply, { reason: 'spam' })", fields);
        }
        const { title, data } = on.modal;
        const { source, channel, user, owners } = on.interaction;
        await this.enter(channel);
        if (user.id !== this.user.id) {
            throw setupProblem(`${this.user.username} can't submit a modal that the bot opened for ${user.username}.`);
        }
        const resolved = await this.resolveFiles(Object.values(fields).flat(), channel);
        const components = submittedModal(data, fields, resolved);
        return this.reply(`submitting "${title}"`, {
            type: InteractionType.ModalSubmit,
            owners,
            channel,
            source,
            data: { custom_id: data.custom_id, components, ...resolved.field() }
        });
    }

    public async send(content: string, { files = [], replyTo }: SendOptions = {}): Promise<TestMessage> {
        if (typeof content !== 'string') throw wrongArgument('first', 'the text', content, PICK_CHANNEL);
        await this.enter(this.channel);
        const { id: channelId } = this.channel;
        const target = replyTo && (await this.reach(replyTo, 'replyTo'));
        const reference = target && { type: MessageReferenceType.Default, message_id: target.data.id };
        const { world } = this.session;
        const call = {
            label: `sent "${content}"`,
            method: 'POST',
            path: Routes.channelMessages(channelId),
            body: { content, ...(reference && { message_reference: reference }) },
            files
        } as const;
        return this.make('this message', call, ({ id }) =>
            this.views.message(world.message(world.channel(channelId), id))
        );
    }

    public async post(
        title: string,
        content: string,
        { tags = [], files = [] }: PostOptions = {}
    ): Promise<TestChannel> {
        if (typeof title !== 'string') throw wrongArgument('first', "the post's title", title, PICK_CHANNEL);
        await this.enter(this.channel);
        const { channel } = this;
        if (!isForum(channel)) {
            throw setupProblem(
                `#${channel.name} isn't a forum. Use send() to write a message in it. To make a forum, call guild.channel(name, { type: ChannelType.GuildForum }).`
            );
        }
        const tagIds = tags.map((name) => {
            const tag = channel.available_tags.find((candidate) => candidate.name === name);
            if (tag) return tag.id;
            throw setupProblem(`#${channel.name} doesn't have the tag "${name}". Pass it in the forum's tags.`);
        });
        const call = {
            label: `posted "${title}"`,
            method: 'POST',
            path: Routes.threads(channel.id),
            body: { name: title, applied_tags: tagIds, message: { content } },
            files
        } as const;
        return this.make('this post', call, ({ id }) => this.views.channel(this.session.world.channel(id)));
    }

    public async edit(message: TestMessage, content: string): Promise<void> {
        const { data } = await this.reach(message);
        const path = Routes.channelMessage(data.channel_id, data.id);
        await this.act('this edit', { label: 'edited a message', method: 'PATCH', path, body: { content } });
    }

    public async delete(message: TestMessage): Promise<void> {
        const { data } = await this.reach(message);
        const path = Routes.channelMessage(data.channel_id, data.id);
        await this.act('this delete', { label: 'deleted a message', method: 'DELETE', path });
    }

    public async react(on: TestMessage, input: EmojiInput): Promise<void> {
        const { data } = await this.reach(on);
        const emoji = emojiText(input);
        const path = Routes.channelMessageOwnReaction(data.channel_id, data.id, emoji);
        await this.act('this reaction', { label: `reacted with ${emoji}`, method: 'PUT', path });
    }

    public async unreact(on: TestMessage, input: EmojiInput): Promise<void> {
        const { data, reactions } = await this.reach(on);
        const emoji = emojiText(input);
        // Discord accepts the request even when the reaction isn't there
        if (reactions.get(emojiKey(emoji))?.has(this.user.id) !== true) {
            throw setupProblem(`${this.user.username} can't take back ${emoji} without reacting with it first.`);
        }
        const path = Routes.channelMessageOwnReaction(data.channel_id, data.id, emoji);
        await this.act('this change', { label: `took back ${emoji}`, method: 'DELETE', path });
    }

    // a person's app calls the same routes as a bot. the rules for both are in those routes
    private async act(what: string, call: LabeledCall): Promise<void> {
        await this.make(what, call, () => undefined);
    }

    private async make<View>(
        what: string,
        { label, ...call }: LabeledCall,
        view: (made: { readonly id: string }) => View
    ): Promise<Awaited<View>> {
        const { username } = this.user;
        try {
            return await this.session.change(`${username} ${label}`, async () => {
                const made = await this.session.discord.act(this.session.world.user(this.user.id), call);
                // looks it up here because the bot can delete it before change() returns
                // justified: Discord answers a POST with what it made, and only a POST reads this
                return view(made as { readonly id: string });
            });
        } catch (error) {
            throw refusedError(`${what} from ${username}`, error);
        }
    }

    // Discord's app only shows someone the channels that they can see
    private async enter(channel: ChannelState): Promise<void> {
        await this.session.start();
        const { world } = this.session;
        const guild = world.guildOf(channel);
        if (guild) requireMember(guild, this.user);
        requireChannel(world, channel);
        if (world.canSee(channel, this.user.id)) return;
        const { username } = this.user;
        if (!guild) throw setupProblem(`${username} can't use ${channel.name}'s direct messages.`);
        throw setupProblem(
            notInPrivateThread(username, channel) ?? `${username} can't use #${channel.name} without ViewChannel.`
        );
    }

    private async reach(on: TestMessage, what = 'The first argument'): Promise<MessageState> {
        if (!(on instanceof TestMessage)) throw wrongValue(what, 'a reply or a message from channel.messages', on);
        const { state } = on;
        const { username, id } = this.user;
        if (on.deleted) {
            throw setupProblem(`Someone deleted that message, and ${username} can't use it anymore.`);
        }
        const { world } = this.session;
        if (state.visibleTo !== undefined && state.visibleTo !== id) {
            const { username: reader } = world.user(state.visibleTo);
            throw setupProblem(`That message is ephemeral. Only ${reader} can see it, and ${username} can't.`);
        }
        await this.enter(world.channel(state.data.channel_id));
        return state;
    }

    private visible(command: DeployedCommand, channel = this.channel): DeployedCommand {
        const { world } = this.session;
        command.requireVisible(world, this.user, channel);
        const blocked = threadBlocks(world, channel, this.user.id, 'command');
        if (blocked === undefined) return command;
        throw setupProblem(`${this.user.username} can't use a command in #${channel.name} because it's ${blocked}.`);
    }

    private resolve(channel = this.channel): Resolved {
        return new Resolved(this.session.discord, this.user, channel);
    }

    private async resolveFiles(inputs: readonly unknown[], channel?: ChannelState): Promise<Resolved> {
        await this.session.discord.messages.uploads.read(inputs);
        return this.resolve(channel);
    }

    private optionsOf({ route, options }: DeployedCommand, inputs: OptionInputs, resolved: Resolved): object[] {
        const unknown = Object.keys(inputs).find((key) => !options.some(({ name }) => name === key));
        if (unknown !== undefined) throw invalidOption(route, unknown, "The command doesn't have that option.");
        return options.flatMap((option) => {
            const input = inputs[option.name];
            if (input === undefined) return [];
            const result = optionValue(option, input, resolved);
            if ('problem' in result) throw invalidOption(route, option.name, result.problem);
            return [{ type: option.type, name: option.name, value: result.value }];
        });
    }

    private async reply(action: string, details: InteractionDetails): Promise<TestReply> {
        return new TestReply(this.views, await this.interact(action, details), action);
    }

    private async interact(action: string, details: InteractionDetails): Promise<Interaction> {
        const { errors, world } = this.session;
        if (this.user.bot === true) {
            throw setupProblem(`${this.user.username} is a bot. Only a person can use commands and buttons.`);
        }
        const { source } = details;
        const channel = details.channel ?? (source ? world.channel(source.data.channel_id) : this.channel);
        const before = errors.count;
        const interaction = await this.session.interact(action, { ...details, user: this.user, channel, source });
        settleAnswer(world, interaction);
        const isAnswered = (): boolean => !UNANSWERED.has(outcomeOf(world, interaction));
        // a refused reply already counts as an error
        if (!isAnswered() && errors.count === before) {
            const got = describeAnswer(world, interaction);
            const missing = new SeedcordError(SeedcordErrorCode.TestingReplyMissing, ['an answer', action, got]);
            errors.addUntil(isAnswered, missing);
        }
        return interaction;
    }
}

const PICK_CHANNEL = 'To use another channel, call in(channel) first.';
const UNANSWERED: ReadonlySet<Outcome> = new Set(['none', 'deferred']);

interface LabeledCall extends UserCall {
    // the error shows this when the bot doesn't finish in time
    readonly label: string;
}

type InteractionDetails = Except<NewInteraction, 'user' | 'channel' | 'source'> &
    Partial<Pick<NewInteraction, 'channel' | 'source'>>;

function commandData({ command: { id, body, guild_id: guildId } }: DeployedCommand): object {
    return { id, name: body.name, type: body.type, ...(guildId !== undefined && { guild_id: guildId }) };
}

function invalidOption(route: string, option: string, reason: string): SeedcordTypeError {
    return new SeedcordTypeError(SeedcordErrorCode.TestingOptionInvalid, [route, option, reason]);
}
