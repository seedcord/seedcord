import { format } from 'node:util';

// %% doesn't take an arg
const SPECIFIER = /%[sdifjoO]/gu;

export function specifierCount(message: string): number {
    return message.match(SPECIFIER)?.length ?? 0;
}

// the edge sink calls this too. workerd's util.format prints what node's does
export function formatMessage(message: string, args: readonly unknown[]): { text: string; rest: unknown[] } {
    const count = specifierCount(message);
    return { text: format(message, ...args.slice(0, count)), rest: args.slice(count) };
}
