import { ComponentType } from 'discord-api-types/v10';

import type { ModalComponent } from '#src/discord/components';
import type { Modal } from '#src/discord/Interactions';
import type { APILabelComponent, APITextInputComponent } from 'discord-api-types/v10';

export type ModalInput = APILabelComponent['component'] | APITextInputComponent;

export interface PlacedInput {
    readonly input: ModalInput;
    readonly label: string;
}

export function inputsIn(component: ModalComponent): PlacedInput[] {
    if (component.type === ComponentType.Label) return [{ input: component.component, label: component.label }];
    if (component.type === ComponentType.ActionRow) {
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- an input in an action row still has its own label
        return component.components.map((input) => ({ input, label: input.label ?? input.custom_id }));
    }
    return [];
}

export function modalInputs({ components }: Modal): PlacedInput[] {
    return components.flatMap(inputsIn);
}
