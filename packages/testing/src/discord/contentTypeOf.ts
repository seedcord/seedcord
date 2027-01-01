import { posix } from 'node:path';

import mime from 'mime';

// Discord sent these types. mime has another type for these extensions, or doesn't know them
const DISCORD_TYPES: Readonly<Record<string, readonly string[]>> = {
    'text/plain': 'tsx jsx go php toml yml yaml lua kt swift cs srt'.split(' '),
    'text/vnd.trolltech.linguist': ['ts'],
    'text/x-python': ['py'],
    'text/x-java': ['java'],
    'text/x-csrc': ['c'],
    'text/x-c++src': ['cpp'],
    'text/x-chdr': ['h'],
    'text/x-sh': ['sh'],
    'text/x-diff': ['diff', 'patch'],
    'application/x-ruby': ['rb'],
    'application/x-msdos-program': ['exe', 'dll'],
    'application/x-gzip': ['gz'],
    'audio/x-wav': ['wav'],
    'audio/flac': ['flac']
};
const BY_EXTENSION = new Map(
    Object.entries(DISCORD_TYPES).flatMap(([type, extensions]) => extensions.map((extension) => [extension, type]))
);

const CAN_HAVE_CHARSET = /^text\/|[/+](?:json|xml|sql|x-ruby)$/;

// Discord ignores the type that the upload has
export function contentTypeOf(filename: string, isText: boolean): string | undefined {
    const extension = posix.extname(filename).slice(1).toLowerCase();
    const type = BY_EXTENSION.get(extension) ?? mime.getType(extension);
    if (!type) return undefined;
    return isText && CAN_HAVE_CHARSET.test(type) ? `${type}; charset=utf-8` : type;
}
