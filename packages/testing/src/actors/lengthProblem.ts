import { countCharacters } from '#src/discord/limits';

import type { APITextInputComponent } from 'discord-api-types/v10';

type LengthLimits = Pick<APITextInputComponent, 'min_length' | 'max_length'>;

export function lengthProblem(text: string, limits: LengthLimits, defaultMax: number): string | undefined {
    const { min_length: min = 0, max_length: max = defaultMax } = limits;
    const count = countCharacters(text);
    if (count < min) return `It needs at least ${String(min)} characters.`;
    return count > max ? `It takes ${String(max)} characters at most.` : undefined;
}
