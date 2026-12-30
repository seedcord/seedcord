import { REST } from '@discordjs/rest';
import { DispatchContext } from '@seedcord/core/internal';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { RESTJSONErrorCodes, Routes } from 'discord-api-types/v10';
import { expect, it, vi } from 'vite-plus/test';

import { ReplySender } from '#reply/ReplySender';
import { stubBus } from '#tests/helpers/fixtures';

vi.unmock('@discordjs/rest');

const INVALID_TOKEN = { code: RESTJSONErrorCodes.InvalidWebhookToken, message: 'Invalid Webhook Token' };

const lateRequests: Record<string, (sender: ReplySender) => Promise<unknown>> = {
    'follow-up': (sender) => sender.followUp('late'),
    edit: (sender) => sender.edit('late'),
    delete: (sender) => sender.delete()
};

it.each(Object.entries(lateRequests))('a late %s leaves the bot logged in', async (_name, sendLate) => {
    const rest = new REST({
        makeRequest: (url) =>
            Promise.resolve(
                url.includes('/webhooks/')
                    ? Response.json(INVALID_TOKEN, { status: HttpStatus.Unauthorized })
                    : Response.json({})
            )
    }).setToken('bot-token');
    const ref = { application_id: '111', id: '222', token: 'expired' };
    const sender = new ReplySender(ref, rest, new DispatchContext('slash', 'ban'), stubBus(), { ephemeral: true });
    await sender.defer();

    await expect(sendLate(sender)).rejects.toMatchObject({ code: RESTJSONErrorCodes.InvalidWebhookToken });

    await expect(rest.get(Routes.user())).resolves.toEqual({});
});
