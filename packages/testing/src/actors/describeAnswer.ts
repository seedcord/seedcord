import { outcomeOf } from '#src/discord/answers';

import type { Outcome } from '#src/discord/answers';
import type { Interaction } from '#src/discord/Interactions';
import type { World } from '#src/discord/World';

const DESCRIPTIONS: Readonly<Record<Outcome, string>> = {
    none: "It didn't answer within 3 seconds. Discord shows an error for that.",
    deferred: "It deferred the reply and hasn't edited it yet. Discord still shows it as thinking.",
    withdrawn: 'It deferred the reply and then deleted it.',
    removed:
        'It deleted the message that had the button. After a confirm or a collector, read its answer from the reply to the command, like prompt.followUps.',
    acknowledged: 'It called deferUpdate() on the message that has the button.',
    message: 'It answered with a message.',
    modal: 'It opened a modal, which you can read with reply.modal.',
    choices: 'It answered with autocomplete choices.'
};

export function describeAnswer(world: World, interaction: Interaction): string {
    return DESCRIPTIONS[outcomeOf(world, interaction)];
}
