import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

import { sentMessages } from '#src/discord/answers';

import { describeAnswer } from './describeAnswer';
import { ownGetters } from './ownGetters';
import { PRINTED, TestMessage } from './TestMessage';
import { TestModal } from './TestModal';

import type { Interaction } from '#src/discord/Interactions';
import type { Views } from './Views';

/**
 * What the bot answered after someone ran a command, used a component, or submitted a modal. You can use it like any
 * other message.
 *
 * After `update()` or `deferUpdate()`, this is the message that has the button or the select menu. If the bot deletes
 * that message without an edit, or deletes its deferred answer, this is the first follow-up. To check that the bot
 * deleted the message with the button, read `deleted` on the object that you clicked.
 *
 * If a click only makes the bot delete the message with the button, only `deleted` works. The other members throw a
 * {@link SeedcordError}. `getConfirmation()` deletes its message if you don't pass `onConfirm` or `onCancel`. Read the
 * bot's answer from the `followUps` of the command's reply then.
 *
 * If the bot opened a modal, only `modal` and `followUps` work until the bot sends a follow-up. The message's own
 * members, like `text`, throw a {@link SeedcordError} that shows what the bot did.
 *
 * To look for a reply in `channel.messages`, compare the `id` because that list has its own object for the message.
 */
export class TestReply extends TestMessage {
    readonly #views: Views;
    readonly #interaction: Interaction;
    readonly #action: string;

    /** @internal */
    constructor(views: Views, interaction: Interaction, action: string) {
        super(views, () => {
            const [first] = sentMessages(interaction);
            if (!first) throw missing(views, interaction, action, 'a message');
            return first;
        });
        this.#views = views;
        this.#interaction = interaction;
        this.#action = action;
        // console.log() would throw if it read a getter for something that the bot didn't send
        if (interaction.answer.kind === 'modal') ownGetters(this, 'modal');
        const showMessage = (): void => ownGetters(this, ...PRINTED, 'followUps');
        if (sentMessages(interaction).length > 0) {
            showMessage();
            return;
        }
        if (!this.#isRemoved) ownGetters(this, 'followUps');
        interaction.onMessage = showMessage;
    }

    /**
     * The modal that the bot opened. Fill it in with `member.submit(reply, fields)`.
     *
     * @throws A {@link SeedcordError} if the bot didn't open a modal.
     */
    public get modal(): TestModal {
        const { answer } = this.#interaction;
        if (answer.kind !== 'modal') throw missing(this.#views, this.#interaction, this.#action, 'a modal');
        return new TestModal(answer.modal);
    }

    /**
     * The messages that the bot sent after this one, oldest first.
     *
     * @throws A {@link SeedcordError} if the bot only deleted the message that had the button.
     */
    public get followUps(): readonly TestMessage[] {
        if (this.#isRemoved) throw missing(this.#views, this.#interaction, this.#action, 'a message');
        const [, ...rest] = sentMessages(this.#interaction);
        return rest.map((message) => this.#views.message(message));
    }

    /** Whether someone deleted the message. This also works when the bot only deleted the message with the button. */
    public override get deleted(): boolean {
        return this.#isRemoved || super.deleted;
    }

    get #isRemoved(): boolean {
        return this.#interaction.answer.kind === 'removed' && sentMessages(this.#interaction).length === 0;
    }

    /** @internal */
    public get interaction(): Interaction {
        return this.#interaction;
    }
}

function missing({ session }: Views, interaction: Interaction, action: string, wanted: string): SeedcordError {
    const got = describeAnswer(session.world, interaction);
    return new SeedcordError(SeedcordErrorCode.TestingReplyMissing, [wanted, action, got]);
}
