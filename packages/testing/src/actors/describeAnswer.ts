import { outcomeOf } from '#src/discord/Interactions';

import type { Interaction, Outcome } from '#src/discord/Interactions';
import type { World } from '#src/discord/World';

const DESCRIPTIONS: Readonly<Record<Outcome, string>> = {
    none: "It didn't answer within 3 seconds. Discord shows an error for that.",
    deferred: "It deferred the reply and hasn't edited it yet. Discord still shows it as thinking.",
    withdrawn: 'It deferred the reply and then deleted it.',
    message: 'It answered with a message.',
    modal: 'It opened a modal, which you can read with reply.modal.',
    choices: 'It answered with autocomplete choices.'
};

export function describeAnswer(world: World, interaction: Interaction): string {
    return DESCRIPTIONS[outcomeOf(world, interaction)];
}
