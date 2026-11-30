import type { AnyInteractionReader } from '#src/handlers/InteractionReader';

function unused(): never {
    throw new Error('this test host never dispatches an interaction');
}

export const unusedReader: AnyInteractionReader = {
    user: unused,
    options: unused,
    focused: unused,
    customId: unused,
    values: unused,
    selected: unused,
    fields: unused,
    fromMessage: unused,
    userTarget: unused,
    memberTarget: unused,
    messageTarget: unused,
    pageContext: unused
};
