import { inspect } from 'node:util';

import { ComponentType } from 'discord-api-types/v10';

import { channelTypeProblem } from './channelTypeProblem';
import { componentProblem } from './componentProblem';
import { isEntity } from './Resolved';
import { TestChannel } from './TestChannel';
import { TestRole } from './TestRole';
import { TestUser } from './TestUser';

import type { LengthRange } from '#src/discord/schemas/problems';
import type { Resolved } from './Resolved';
import type {
    APICheckboxGroupComponent,
    APIFileUploadComponent,
    APIRadioGroupComponent,
    APISelectMenuComponent,
    APIStringSelectComponent
} from 'discord-api-types/v10';

/** What someone picks in a select menu: an option's value or label, or a user, role, or channel. */
export type SelectValue = string | TestUser | TestRole | TestChannel;

type OptionList = APIStringSelectComponent | APIRadioGroupComponent | APICheckboxGroupComponent;
type PickList = OptionList | APISelectMenuComponent | APIFileUploadComponent;

const ENTITIES = {
    [ComponentType.UserSelect]: { wanted: 'users', types: [TestUser] },
    [ComponentType.RoleSelect]: { wanted: 'roles', types: [TestRole] },
    [ComponentType.MentionableSelect]: { wanted: 'users and roles', types: [TestUser, TestRole] },
    [ComponentType.ChannelSelect]: { wanted: 'channels', types: [TestChannel] },
    [ComponentType.FileUpload]: { wanted: 'files', types: [File] }
} as const;

export function pickedValues(input: PickList, name: string, picked: readonly unknown[], resolved: Resolved): string[] {
    const { min, max } = rangeOf(input);
    const count = `the test picked ${String(picked.length)}.`;
    if (picked.length < min) throw componentProblem(name, `It needs at least ${String(min)} picked, and ${count}`);
    if (picked.length > max) throw componentProblem(name, `It takes ${String(max)} at most, and ${count}`);

    const values = picked.map((value) => {
        if ('options' in input) return pickedOption(input, name, value);
        const { wanted, types } = ENTITIES[input.type];
        if (!isEntity(value) || !types.some((type) => value instanceof type)) {
            throw componentProblem(name, `It takes ${wanted} from the test, and the test picked ${inspect(value)}.`);
        }
        const problem = channelTypeProblem(input, value);
        if (problem !== undefined) throw componentProblem(name, problem);
        return resolved.add(value);
    });
    if (new Set(values).size < values.length) throw componentProblem(name, 'The test picked the same one twice.');
    return values;
}

function rangeOf(input: PickList): LengthRange {
    if (input.type === ComponentType.RadioGroup) return { min: 1, max: 1 };
    const everyOption = input.type === ComponentType.CheckboxGroup ? input.options.length : 1;
    return { min: input.min_values ?? 1, max: input.max_values ?? everyOption };
}

function pickedOption({ options }: OptionList, name: string, wanted: unknown): string {
    // two options can have the same label, but never the same value
    const byValue = options.filter(({ value }) => value === wanted);
    const matches = byValue.length > 0 ? byValue : options.filter(({ label }) => label === wanted);
    const [option] = matches;
    if (!option) throw componentProblem(name, `Its options are ${valuesOf(options)}.`);
    if (matches.length === 1) return option.value;
    throw componentProblem(name, `Several options have that label. Use their values: ${valuesOf(matches)}.`);
}

function valuesOf(options: OptionList['options']): string {
    return options.map(({ value }) => `"${value}"`).join(', ');
}
