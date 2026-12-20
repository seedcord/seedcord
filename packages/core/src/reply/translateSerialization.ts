// delete this whole thing once we move to djs 2.0 when it releases. well depends on err messages and
// how helpful they are. might need to update this to "translate" the new zod ones

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { pluralize } from '@seedcord/utils/internal';

const allOf = new Intl.ListFormat('en', { type: 'conjunction' });
const oneOf = new Intl.ListFormat('en', { type: 'disjunction' });

// the cap bounds the recursion because shapeshift aggregate errors nest
const MAX_DEPTH = 8;

interface ShapeshiftLike {
    readonly message?: unknown;
    readonly errors?: unknown;
    readonly constraint?: unknown;
    readonly validator?: unknown;
    readonly expected?: unknown;
    readonly given?: unknown;
}

const OPERATOR_WORD: Record<string, string> = {
    '<=': 'at most',
    '>=': 'at least',
    '<': 'fewer than',
    '>': 'more than'
};

const KIND_WORD: Record<string, string> = {
    string: 'a string',
    number: 'a number',
    boolean: 'a boolean',
    bigint: 'a bigint',
    array: 'a list',
    tuple: 'a list',
    date: 'a date',
    object: 'an object'
};

function asRecord(value: unknown): ShapeshiftLike | null {
    return typeof value === 'object' && value !== null ? value : null;
}

function firstLine(message: unknown): string {
    if (typeof message !== 'string') return 'unknown validation failure';
    return message.split('\n')[0] ?? message;
}

// strings over this limit render as a character count
const GIVEN_PREVIEW_LIMIT = 40;

function gotPhrase(given: unknown): string {
    if (given === undefined) return 'nothing';
    if (given === null) return 'null';
    if (typeof given === 'string') {
        if (given.length === 0) return 'an empty string';
        if (given.length > GIVEN_PREVIEW_LIMIT) return `${given.length} characters`;
        return JSON.stringify(given);
    }
    if (Array.isArray(given)) return given.length === 0 ? 'an empty list' : `${given.length} items`;
    if (typeof given === 'number' || typeof given === 'bigint' || typeof given === 'boolean') return String(given);
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- a null-prototype value has no constructor at runtime
    if (typeof given === 'object') return given.constructor?.name ?? 'an object';
    return typeof given;
}

// shapeshift constraint strings take the form 'expected.length >= 1' or 'expected <= 16777215'
function needPhrase(expected: string, given: unknown): string | null {
    const bounds = [...expected.matchAll(/expected(\.length)?\s*(<=|>=|<|>)\s*(\d+)/g)];
    if (bounds.length === 0) return null;
    const phrases = bounds.map(([, lengthPart, operator, limit]) => {
        const word = OPERATOR_WORD[operator ?? ''] ?? operator ?? '';
        if (!lengthPart) return `${word} ${limit}`;
        const unit = typeof given === 'string' ? 'character' : 'item';
        return `${word} ${limit} ${pluralize(Number(limit), unit)}`;
    });
    return allOf.format(phrases);
}

function instanceName(expected: unknown): string {
    if (typeof expected === 'function' && expected.name) return expected.name;
    return 'specific class instance';
}

function describeLeaf(record: ShapeshiftLike): string {
    if (typeof record.constraint === 'string') {
        const need = typeof record.expected === 'string' ? needPhrase(record.expected, record.given) : null;
        if (need) return `need ${need}, got ${gotPhrase(record.given)}`;
        return `${firstLine(record.message)}${'given' in record ? ` (got ${gotPhrase(record.given)})` : ''}`;
    }
    if (typeof record.expected === 'function') {
        return `need a ${instanceName(record.expected)}, got ${gotPhrase(record.given)}`;
    }
    if (typeof record.validator === 'string') {
        const kind = KIND_WORD[record.validator.replace(/^s\./, '').replace(/\(.*$/, '')];
        if (kind) return `need ${kind}, got ${gotPhrase(record.given)}`;
        return `${firstLine(record.message)}, got ${gotPhrase(record.given)}`;
    }
    return firstLine(record.message);
}

function describeUnion(branches: unknown[], depth: number): string {
    const records: ShapeshiftLike[] = [];
    for (const branch of branches) {
        const record = asRecord(branch);
        if (record) records.push(record);
    }
    const bounded = records.find((record) => typeof record.constraint === 'string');
    if (bounded) return describeLeaf(bounded);

    const names: string[] = [];
    let allInstances = records.length > 0;
    for (const record of records) {
        if (typeof record.expected === 'function') names.push(instanceName(record.expected));
        else allInstances = false;
    }
    if (allInstances) {
        return `need a ${oneOf.format(new Set(names))}, got ${gotPhrase(records[0]?.given)}`;
    }
    return detailOf(branches[0], depth + 1);
}

// shapeshift nests errors as [key, inner] tuples
function detailOf(value: unknown, depth: number): string {
    const record = asRecord(value);
    if (!record || depth >= MAX_DEPTH) return firstLine(record?.message);

    if (Array.isArray(record.errors) && record.errors.length > 0) {
        const errors = record.errors as unknown[];
        const [first] = errors;
        if (Array.isArray(first)) {
            const [key, inner] = first as [unknown, unknown];
            return `${String(key)}: ${detailOf(inner, depth + 1)}`;
        }
        return describeUnion(errors, depth);
    }

    return describeLeaf(record);
}

// a shapeshift throw becomes an actionable message with the cause kept, while anything else contributes its own message as the detail
export function translateSerializationError(
    error: unknown,
    componentClass: string,
    index: number,
    routeId: string
): SeedcordError<SeedcordErrorCode.ReplyComponentSerialization> {
    const detail = detailOf(error, 0);
    return new SeedcordError(SeedcordErrorCode.ReplyComponentSerialization, [componentClass, index, detail, routeId], {
        cause: error
    });
}
