import { MessageFlags } from 'discord-api-types/v10';

import type { Choice, Interaction, Modal } from './Interactions';
import type { MessageState } from './state';
import type { World } from './World';

export type Answer =
    | { readonly kind: 'none' }
    // a deferred reply is a message with the Loading flag
    | { readonly kind: 'message'; readonly message: MessageState }
    | { readonly kind: 'acknowledged'; readonly message: MessageState }
    // the bot called deferUpdate() and then deleted the message without an edit
    | { readonly kind: 'removed' }
    | { readonly kind: 'modal'; readonly modal: Modal }
    | { readonly kind: 'choices'; readonly choices: readonly Choice[] };

// 'withdrawn' means that the bot deferred and then deleted the empty message
export type Outcome = Answer['kind'] | 'deferred' | 'withdrawn';

export function isLoading({ data }: MessageState): boolean {
    return ((data.flags ?? 0) & MessageFlags.Loading) !== 0;
}

export function outcomeOf({ messages, channels }: World, { answer }: Interaction): Outcome {
    if (answer.kind !== 'message' || !isLoading(answer.message)) return answer.kind;
    const { id, channel_id: channelId } = answer.message.data;
    return messages.has(id) && channels.has(channelId) ? 'deferred' : 'withdrawn';
}

export function hasAnswer(world: World, interaction: Interaction): boolean {
    const outcome = outcomeOf(world, interaction);
    return outcome !== 'none' && outcome !== 'deferred';
}

// call this once the click is over because a test can still read a message that the bot deletes later
export function settleAnswer({ messages }: World, interaction: Interaction): void {
    const { answer } = interaction;
    if (answer.kind !== 'acknowledged' || messages.has(answer.message.data.id)) return;
    if (answer.message.edits === interaction.sourceEdits) interaction.answer = { kind: 'removed' };
}

export function sentMessages({ answer, followUps }: Interaction): readonly MessageState[] {
    const message = messageIn(answer);
    return message && !isLoading(message) ? [message, ...followUps] : followUps;
}

export function messageIn(answer: Answer): MessageState | undefined {
    return 'message' in answer ? answer.message : undefined;
}
