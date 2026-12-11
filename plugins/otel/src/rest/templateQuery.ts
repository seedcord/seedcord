import { isSnowflake } from '@seedcord/errors/internal';

// only true and false can't hold user input. a member search's query can be all digits, like a phone number
function templateValue(value: string): string {
    if (isSnowflake(value)) return '{id}';
    return value === 'true' || value === 'false' ? value : '{value}';
}

export function templateQuery(params: URLSearchParams): string {
    return params
        .entries()
        .map(([key, value]) => `${key}=${templateValue(value)}`)
        .toArray()
        .join('&');
}
