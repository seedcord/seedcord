import type { APIUser } from 'discord-api-types/v10';

export function newUser(id: string, username: string, bot: boolean): APIUser {
    return {
        id,
        username,
        discriminator: bot ? '0000' : '0',
        global_name: bot ? null : username,
        avatar: null,
        ...(bot && { bot })
    };
}
