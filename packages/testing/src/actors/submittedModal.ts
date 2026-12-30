import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { ComponentType } from 'discord-api-types/v10';

import { componentProblem } from './componentProblem';
import { lengthProblem } from './lengthProblem';
import { inputsIn, modalInputs } from './modalInputs';
import { pickedValues } from './pickedValues';

import type { Modal } from '#src/discord/Interactions';
import type { ModalInput, PlacedInput } from './modalInputs';
import type { SelectValue } from './pickedValues';
import type { Resolved } from './Resolved';
import type { APITextInputComponent } from 'discord-api-types/v10';
import type { Arrayable } from 'type-fest';

const MAX_TEXT_LENGTH = 4000;

/** What someone enters in one input of a modal. */
export type ModalFieldValue = Arrayable<SelectValue> | Arrayable<File> | boolean | number;
/** What someone enters in a modal, by each input's custom id or label. */
export type ModalFieldValues = Readonly<Record<string, ModalFieldValue>>;

// the components Discord sends back when someone submits the modal
export function submittedModal(modal: Modal, values: ModalFieldValues, resolved: Resolved): object[] {
    const inputs = modalInputs(modal);
    const keys = Object.keys(values);
    for (const name of keys) {
        const found = inputs.filter((placed) => isNamed(placed, name));
        if (found.length === 0) {
            throw new SeedcordError(SeedcordErrorCode.TestingComponentMissing, [
                `The field "${name}"`,
                `the modal "${modal.title}"`,
                inputs.map(({ label }) => `"${label}"`)
            ]);
        }
        if (found.length > 1) {
            const ids = found.map(({ input }) => `"${input.custom_id}"`).join(', ');
            const reason = `${String(found.length)} fields have that label. Use their custom ids: ${ids}.`;
            throw componentProblem(`the field "${name}"`, reason);
        }
    }
    const submit = (placed: PlacedInput): object => {
        const { input, label } = placed;
        const { type, id, custom_id: customId } = input;
        const field = `the field "${label}"`;
        const [name, ...others] = keys.filter((key) => isNamed(placed, key));
        if (others.length > 0) {
            const both = [name, ...others].map((key) => `"${String(key)}"`).join(' and ');
            throw componentProblem(field, `The test filled it in twice, as ${both}.`);
        }
        const given = name === undefined ? undefined : values[name];
        const entered = given === undefined ? untouched(input, field) : filled(input, field, given, resolved);
        return { type, id, custom_id: customId, ...entered };
    };

    return modal.components.map((component) => {
        const { type, id } = component;
        const submitted = inputsIn(component).map(submit);
        if (type === ComponentType.Label) return { type, id, component: submitted[0] };
        return submitted.length > 0 ? { type, id, components: submitted } : { type, id };
    });
}

function isNamed({ input, label }: PlacedInput, name: string): boolean {
    return input.custom_id === name || label === name;
}

type Entered = { value: string | number | boolean | null } | { values: string[] };

function untouched(input: ModalInput, field: string): Entered {
    const prefilled = prefilledIn(input);
    const isEmpty =
        'values' in prefilled ? prefilled.values.length === 0 : prefilled.value === null || prefilled.value === '';
    if (isEmpty && isRequired(input)) throw componentProblem(field, "It's required, and the test didn't fill it in.");
    return prefilled;
}

function isRequired(input: ModalInput): boolean {
    return 'required' in input ? input.required : input.type !== ComponentType.Checkbox;
}

function filled(input: ModalInput, field: string, given: ModalFieldValue, resolved: Resolved): Entered {
    switch (input.type) {
        case ComponentType.TextInput: {
            if (typeof given === 'string') return { value: typed(input, field, given) };
            throw componentProblem(field, 'It takes text.');
        }
        case ComponentType.Checkbox: {
            if (typeof given === 'boolean') return { value: given };
            throw componentProblem(field, 'It takes true or false.');
        }
        case ComponentType.ColorPicker: {
            if (typeof given === 'number') return { value: given };
            throw componentProblem(field, 'It takes a color as a number, like 0xff0000.');
        }
        default: {
            const picked = [given].flat();
            const isCleared = picked.length === 0;
            if (isCleared && isRequired(input)) throw componentProblem(field, "It's required, and its list is empty.");
            // an optional field can be empty, whatever its min_values is
            const values = isCleared ? [] : pickedValues(input, field, picked, resolved);
            return input.type === ComponentType.RadioGroup ? { value: values[0] ?? null } : { values };
        }
    }
}

function typed(input: APITextInputComponent, field: string, text: string): string {
    if (text === '') {
        if (isRequired(input)) throw componentProblem(field, "It's required, and its text is empty.");
        return text;
    }
    const problem = lengthProblem(text, input, MAX_TEXT_LENGTH);
    if (problem !== undefined) throw componentProblem(field, problem);
    return text;
}

// what Discord submits for an input that nobody touched
function prefilledIn(input: ModalInput): Entered {
    switch (input.type) {
        case ComponentType.TextInput: {
            return { value: input.value ?? '' };
        }
        case ComponentType.Checkbox: {
            return { value: input.default ?? false };
        }
        case ComponentType.ColorPicker: {
            return { value: input.default ?? null };
        }
        case ComponentType.RadioGroup: {
            return { value: input.options.find((option) => option.default)?.value ?? null };
        }
        case ComponentType.CheckboxGroup:
        case ComponentType.StringSelect: {
            return { values: input.options.filter((option) => option.default).map(({ value }) => value) };
        }
        case ComponentType.FileUpload: {
            return { values: [] };
        }
        default: {
            return { values: (input.default_values ?? []).map(({ id }) => id) };
        }
    }
}
