import { wrongValue } from '#src/wrongValue';

export function requireList(name: string, value: unknown, example: string): void {
    if (!Array.isArray(value)) throw wrongValue(name, `a list, like ${example}`, value);
}
