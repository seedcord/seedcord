import documented from './routes.json' with { type: 'json' };

import type { Method } from '#src/discord/ApiRequest';

const ID_NAME = /_id(?:_\d)?$/;
const ID = /^(?::\w+|\d+|\*)$/;

// a test can write /channels/:id or /channels/123 for the documented /channels/:channel_id
export function isDocumented(method: Method, path: string): boolean {
    // a test's route with {channel.id} from Discord's docs never matches a request
    if (path.includes('{')) return false;
    return Object.entries(documented).some(([route, methods]) => {
        if (!methods.includes(method)) return false;
        const match = new URLPattern({ pathname: route }).exec({ pathname: path });
        if (!match) return false;
        return Object.entries(match.pathname.groups).every(([name, part = '']) => !ID_NAME.test(name) || ID.test(part));
    });
}
