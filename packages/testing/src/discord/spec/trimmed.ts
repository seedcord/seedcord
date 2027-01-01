import { isPlainObject } from 'es-toolkit/predicate/isPlainObject';
import { z } from 'zod';

import { broken } from '#src/discord/schemas/problems';

// blankCodes are Discord's errors for a text that only has spaces in it
export function trimmed<Body>(schema: z.ZodType<Body>, field: string, ...blankCodes: string[]): z.ZodType<Body> {
    return z
        .unknown()
        .transform((body, { issues }) => {
            if (!isPlainObject(body)) return body;
            const { [field]: text } = body;
            if (typeof text !== 'string') return body;
            const rest = text.trim();
            if (rest === '') issues.push(...blankCodes.map((code) => broken([field], code, 'This field is blank')));
            return { ...body, [field]: rest };
        })
        .pipe(schema);
}

export function trimmedName<Body>(schema: z.ZodType<Body>, ...blankCodes: string[]): z.ZodType<Body> {
    return trimmed(schema, 'name', 'BASE_TYPE_BAD_LENGTH', ...blankCodes);
}
