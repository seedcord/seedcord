import type { FieldError } from './Refusal';

// `length` counts an emoji like 😀 as two characters but Discord counts it as one
export function countCharacters(text: string | null | undefined): number {
    return [...(text ?? '')].length;
}

export function tooLong(max: number | bigint): FieldError {
    return { code: 'BASE_TYPE_MAX_LENGTH', message: `Must be ${String(max)} or fewer in length.` };
}

export function tooShort(min: number | bigint): FieldError {
    return { code: 'BASE_TYPE_MIN_LENGTH', message: `Must be ${String(min)} or more in length.` };
}

export function tooHigh(max: number | bigint): FieldError {
    return { code: 'NUMBER_TYPE_MAX', message: `int value should be less than or equal to ${String(max)}.` };
}

export function tooLow(min: number | bigint): FieldError {
    return { code: 'NUMBER_TYPE_MIN', message: `int value should be greater than or equal to ${String(min)}.` };
}
