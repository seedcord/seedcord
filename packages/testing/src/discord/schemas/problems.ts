import { tooHigh, tooLong, tooLow, tooShort } from '#src/discord/limits';

import type { FieldError } from '#src/discord/Refusal';
import type { z } from 'zod';

type Issue = z.core.$ZodIssue;

export type Broken = Generator<z.core.$ZodRawIssue>;

export interface LengthRange {
    readonly min: number;
    readonly max: number;
}

export function broken(path: readonly PropertyKey[], code: string, message: string): z.core.$ZodRawIssue {
    return { code: 'custom', path: [...path], message, params: { discord: code }, input: undefined };
}

export function outsideLimit(path: readonly PropertyKey[], { code, message }: FieldError): z.core.$ZodRawIssue {
    return broken(path, code, message);
}

export function required(path: readonly PropertyKey[]): z.core.$ZodRawIssue {
    return broken(path, 'BASE_TYPE_REQUIRED', 'This field is required');
}

export function reports<Body>(problems: (body: Body) => Broken): (payload: z.core.ParsePayload<Body>) => void {
    return ({ value, issues }) => {
        issues.push(...problems(value));
    };
}

// zod reports the problems of every branch of a union, even the branches for another type
export function flatten(issue: Issue): Issue[] {
    if (issue.code !== 'invalid_union' || issue.errors.length === 0) return [issue];
    const meant = issue.errors.filter((branch) => !branch.some(isOtherKind));
    const [closest] = meant.toSorted((left, right) => left.length - right.length);
    if (!closest) return [wrongTypeIn(issue) ?? { ...issue, errors: [] }];
    return closest.flatMap((inner) => flatten({ ...inner, path: [...issue.path, ...inner.path] }));
}

// for input of a type that every branch rejects, like a number for text or null
function wrongTypeIn({ errors, path, input }: z.core.$ZodIssueInvalidUnion): Issue | undefined {
    const issues = errors.flat();
    const wrongTypes = issues.filter(isWrongType);
    if (wrongTypes.length < issues.length) return undefined;
    const wrong = wrongTypes.find(({ expected }) => expected !== 'null');
    return wrong && { ...wrong, path, input };
}

function isWrongType(issue: Issue): issue is z.core.$ZodIssueInvalidType {
    return issue.code === 'invalid_type' && issue.path.length === 0;
}

function isOtherKind(issue: Issue): boolean {
    return isWrongType(issue) || (issue.code === 'invalid_value' && issue.path[0] === 'type');
}

// Discord uses another code for a length with a minimum and a maximum
export function fieldErrors(issue: Issue, range?: LengthRange): FieldError[] {
    if (issue.code === 'custom') return [{ code: String(issue.params?.discord), message: issue.message }];
    if (issue.input === undefined) return [{ code: 'BASE_TYPE_REQUIRED', message: 'This field is required' }];
    switch (issue.code) {
        case 'too_big':
        case 'too_small': {
            return [limitError(issue, range)];
        }
        case 'invalid_value': {
            return [
                { code: 'ENUM_TYPE_COERCE', message: `Value ${JSON.stringify(issue.input)} is not a valid enum value.` }
            ];
        }
        case 'invalid_union': {
            return [{ code: 'UNION_TYPE_CHOICES', message: 'This component or option type is not allowed here.' }];
        }
        case 'invalid_format': {
            return formatErrors(issue);
        }
        case 'invalid_type': {
            return [wrongType(issue)];
        }
        default: {
            return [invalid(issue)];
        }
    }
}

function wrongType(issue: z.core.$ZodIssueInvalidType): FieldError {
    const value = JSON.stringify(issue.input);
    switch (issue.expected) {
        case 'number':
        case 'int': {
            return { code: 'NUMBER_TYPE_COERCE', message: `Value ${value} is not int.` };
        }
        case 'string': {
            return { code: 'STRING_TYPE_CONVERT', message: `Could not interpret ${value} as string.` };
        }
        case 'array': {
            return { code: 'LIST_TYPE_CONVERT', message: 'Only iterables may be used in a ListType' };
        }
        default: {
            return invalid(issue);
        }
    }
}

function invalid({ message }: Issue): FieldError {
    return { code: 'BASE_TYPE_INVALID', message };
}

const WEB_SCHEMES = ['http', 'https'];
export const LINK_SCHEMES = [...WEB_SCHEMES, 'discord'];
const MALFORMED_URL: FieldError = { code: 'URL_TYPE_INVALID_URL', message: 'Not a well formed URL.' };
const invalidScheme = (schemes = WEB_SCHEMES): FieldError => ({
    code: 'URL_TYPE_INVALID_SCHEME',
    message: `Scheme must be one of ${schemes.join(', ')}.`
});

export function* schemeProblems(url: string | undefined, path: readonly PropertyKey[], schemes = WEB_SCHEMES): Broken {
    if (!url) return;
    const { protocol = '', host } = URL.parse(url) ?? {};
    if (schemes.includes(protocol.slice(0, -1))) return;
    const errors = host ? [invalidScheme(schemes)] : [invalidScheme(schemes), MALFORMED_URL];
    for (const { code, message } of errors) yield broken(path, code, message);
}

const MEDIA = new Set<PropertyKey | undefined>(['image', 'thumbnail', 'media']);

function formatErrors(issue: z.core.$ZodIssueInvalidStringFormat): FieldError[] {
    if (issue.format === 'datetime') {
        return [{ code: 'DATE_TIME_TYPE_PARSE', message: 'Could not parse the timestamp.' }];
    }
    if (issue.format !== 'url') return [invalid(issue)];
    const [, parent] = issue.path.toReversed();
    return MEDIA.has(parent) ? [MALFORMED_URL] : [invalidScheme(), MALFORMED_URL];
}

function limitError(issue: z.core.$ZodIssueTooBig | z.core.$ZodIssueTooSmall, range?: LengthRange): FieldError {
    const isLength = issue.origin === 'string' || issue.origin === 'array';
    if (isLength && range) {
        const message = `Must be between ${String(range.min)} and ${String(range.max)} in length.`;
        return { code: 'BASE_TYPE_BAD_LENGTH', message };
    }
    if (issue.code === 'too_big') return isLength ? tooLong(issue.maximum) : tooHigh(issue.maximum);
    return isLength ? tooShort(issue.minimum) : tooLow(issue.minimum);
}
