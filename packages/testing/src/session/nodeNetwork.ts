import { HttpRequestInterceptor } from '@mswjs/interceptors/http';
import { asError } from '@seedcord/utils/internal';

import { Discord } from '#src/discord/Discord';

import { callDiscordWith } from './network';

// covers what doesn't use the global fetch, like undici in discord.js and node:https in axios
export function takeOverNodeNetwork(): void {
    const interceptor = new HttpRequestInterceptor();
    interceptor.on('request', async ({ request, controller }) => {
        if (!Discord.serves(request.url)) return;
        try {
            controller.respondWith(await callDiscordWith(request));
        } catch (error) {
            controller.errorWith(asError(error));
        }
    });
    interceptor.apply();
}
