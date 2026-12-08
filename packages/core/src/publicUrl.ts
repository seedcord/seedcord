import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError, SeedcordTypeError } from '@seedcord/errors/internal';
import { toBaseUrl, webUrl } from '@seedcord/utils/internal/http';

// what core.url returns on every runtime. fallback is the address that seedcord dev serves the bot at
export function publicUrl(configured: string | URL | undefined, fallback: string | undefined): URL {
    const address = configured ?? fallback;
    if (address === undefined) throw new SeedcordError(SeedcordErrorCode.CoreServerUrlUnset);

    const url = webUrl(String(address));
    if (url === undefined) {
        throw new SeedcordTypeError(SeedcordErrorCode.CoreServerUrlInvalid, [String(address)]);
    }
    return toBaseUrl(url);
}
