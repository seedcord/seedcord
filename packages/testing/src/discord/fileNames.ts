import { randomBytes } from 'node:crypto';
import { posix } from 'node:path';

import { cloneDeepWith } from 'es-toolkit/object/cloneDeepWith';

// in front of the name of a file that the same message uploads
export const REFERENCE = 'attachment://';

const LINK_FIELDS = new Set<PropertyKey | undefined>(['url', 'icon_url']);
const RANDOM_BYTES = 8;

// Discord's names match the ones from secure_filename() in Python's werkzeug
export function cleanFileName(name: string): string {
    const { name: stem, ext } = posix.parse(name);
    const isEmpty = onlySafe(stem) === '';
    return onlySafe(isEmpty ? `${randomBytes(RANDOM_BYTES).toString('hex')}${ext}` : name);
}

// clean the names before the url check because a url can't have a space in its host
export function withCleanReferences(body: unknown): unknown {
    return cloneDeepWith(body, (value, key) => {
        if (!LINK_FIELDS.has(key) || typeof value !== 'string' || !value.startsWith(REFERENCE)) return undefined;
        return REFERENCE + cleanFileName(value.slice(REFERENCE.length));
    });
}

function onlySafe(name: string): string {
    return name
        .normalize('NFKD')
        .replaceAll('/', ' ')
        .replaceAll(/[^\w.\s-]/g, '')
        .trim()
        .replaceAll(/\s+/g, '_')
        .replaceAll(/^[._]+|[._]+$/g, '');
}
