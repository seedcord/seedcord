import { detectProvider } from 'std-env';

// std-env's own isCI reads the env once on import. this is the same rule, read on each call
export function isCI(): boolean {
    return Boolean(process.env.CI) || detectProvider().ci !== false;
}
