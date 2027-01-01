import { mapValues } from 'es-toolkit/object/mapValues';
import { omitBy } from 'es-toolkit/object/omitBy';
import { isNull } from 'es-toolkit/predicate/isNull';
import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';

import type { z } from 'zod';

// Discord accepts null for a missing field. discord-api-types has most of these fields without null in their type
export function withoutNulls<Body>(schema: z.ZodType<Body>): z.ZodType<Body> {
    // justified: only removes null from fields that Body has as optional
    return schema.transform((body) => removeNulls(body) as Body);
}

// for an edit, where content: null clears the text
export function withoutNestedNulls<Body extends object>(schema: z.ZodType<Body>): z.ZodType<Body> {
    // justified: the same as in withoutNulls()
    return schema.transform((body) => mapValues(body, removeNulls) as Body);
}

function removeNulls(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(removeNulls);
    return isPlainObject(value) ? mapValues(omitBy(value, isNull), removeNulls) : value;
}
