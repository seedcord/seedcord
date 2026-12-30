import { placeError, Refusal } from '#src/discord/Refusal';

import { fieldErrors } from './problems';

import type { RefusalTree } from '#src/discord/Refusal';
import type { z } from 'zod';

export function validate<Output>(schema: z.ZodType<Output>, body: unknown, hint?: string): Output {
    const result = schema.safeParse(body, { reportInput: true });
    if (result.success) return result.data;

    const errors: RefusalTree = {};
    for (const issue of result.error.issues) {
        for (const error of fieldErrors(issue)) placeError(errors, issue.path.map(String), error);
    }
    throw Refusal.invalidBody(errors, hint);
}
