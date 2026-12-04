import { asError } from '@seedcord/utils/internal';

export function messageOf(error: unknown): string {
    return asError(error).message;
}
