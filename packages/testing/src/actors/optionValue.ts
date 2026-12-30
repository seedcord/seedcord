import { ApplicationCommandOptionType as OptionType } from 'discord-api-types/v10';

import { channelTypeProblem } from './channelTypeProblem';
import { lengthProblem } from './lengthProblem';
import { isEntity } from './Resolved';
import { TestChannel } from './TestChannel';
import { TestRole } from './TestRole';
import { TestUser } from './TestUser';

import type { ValueOption } from '#src/discord/schemas/command';
import type { Resolved } from './Resolved';

const MAX_STRING_LENGTH = 6000;

type Scalar = string | number | boolean;
type OptionResult = { readonly value: Scalar } | { readonly problem: string };

// what Discord would send for the value, or why its client wouldn't accept it
export function optionValue(option: ValueOption, value: unknown, resolved: Resolved): OptionResult {
    const problem = problemWith(option, value);
    if (problem !== undefined) return { problem };
    // justified: problemWith() accepted the value's type
    return { value: isEntity(value) ? resolved.add(value) : (value as Scalar) };
}

const EXPECTED = {
    [OptionType.String]: ['a string', (value: unknown) => typeof value === 'string'],
    [OptionType.Integer]: ['a whole number', Number.isSafeInteger],
    [OptionType.Number]: ['a number', Number.isFinite],
    [OptionType.Boolean]: ['true or false', (value: unknown) => typeof value === 'boolean'],
    [OptionType.User]: ['a user', (value: unknown) => value instanceof TestUser],
    [OptionType.Role]: ['a role', (value: unknown) => value instanceof TestRole],
    [OptionType.Channel]: ['a channel', (value: unknown) => value instanceof TestChannel],
    [OptionType.Mentionable]: [
        'a user or a role',
        (value: unknown) => value instanceof TestUser || value instanceof TestRole
    ],
    [OptionType.Attachment]: ['a File', (value: unknown) => value instanceof File]
} satisfies Record<ValueOption['type'], [string, (value: unknown) => boolean]>;

function problemWith(option: ValueOption, value: unknown): string | undefined {
    const [expected, accepts] = EXPECTED[option.type];
    if (!accepts(value)) return `It takes ${expected}.`;
    if ('choices' in option && option.choices.length > 0 && !option.choices.some((choice) => choice.value === value)) {
        return `Its choices are ${option.choices.map((choice) => JSON.stringify(choice.value)).join(', ')}.`;
    }
    // nobody can send an option that they left empty
    if (value === '') return 'Its text is empty.';
    if (typeof value === 'string') {
        return lengthProblem(value, option.type === OptionType.String ? option : {}, MAX_STRING_LENGTH);
    }
    if (typeof value === 'number') return rangeProblem(option, value);
    return channelTypeProblem(option, value);
}

function rangeProblem(option: ValueOption, value: number): string | undefined {
    const { min_value: min = -Infinity, max_value: max = Infinity } = 'min_value' in option ? option : {};
    if (value < min) return `Its lowest value is ${String(min)}.`;
    return value > max ? `Its highest value is ${String(max)}.` : undefined;
}
