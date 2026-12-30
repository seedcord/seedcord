import { componentText } from '#src/discord/components';

import { modalInputs } from './modalInputs';
import { ownGetters } from './ownGetters';

import type { Modal } from '#src/discord/Interactions';
import type { ModalInput } from './modalInputs';

/** One input in a modal. */
export interface TestModalField {
    readonly customId: string;
    readonly label: string;
    /** The input as Discord's API returns it, for anything else, like a placeholder or a menu's options. */
    readonly data: Readonly<ModalInput>;
}

/** A modal that the bot opened for someone. */
export class TestModal {
    readonly #modal: Modal;

    /** @internal */
    constructor(modal: Modal) {
        this.#modal = modal;
        ownGetters(this, 'title', 'text', 'fields', 'data');
    }

    /** The title at the top of the modal. */
    public get title(): string {
        return this.#modal.title;
    }

    /** The text displays in the modal, one line for each. */
    public get text(): string {
        return componentText(this.#modal.components).join('\n');
    }

    /** The modal's inputs, from top to bottom. */
    public get fields(): readonly TestModalField[] {
        return modalInputs(this.#modal).map(({ input, label }) => ({ customId: input.custom_id, label, data: input }));
    }

    /** The modal with Discord's defaults filled in. Use it for anything that this class doesn't cover. */
    public get data(): Readonly<Modal> {
        return this.#modal;
    }
}
