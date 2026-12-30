import { GatewayDispatchEvents, MessageReferenceType, MessageType } from 'discord-api-types/v10';

import { route } from './Route';

import type { ApiRequest } from '#src/discord/ApiRequest';
import type { ChannelState, MessageState } from '#src/discord/state';
import type { Route } from './Route';
import type { RouteContext } from './RouteContext';

const PAGE = { fallback: 50, max: 50 };
const PINS = '/channels/:channel/messages/pins';

export function pinRoutes(context: RouteContext): Route[] {
    const { world, messages } = context;
    const setPinned = (message: MessageState, pinnedAt: string | undefined): ChannelState => {
        const channel = world.channel(message.data.channel_id);
        message.pinnedAt = pinnedAt;
        message.data.pinned = pinnedAt !== undefined;
        messages.changed(message);
        world.emit(GatewayDispatchEvents.ChannelPinsUpdate, {
            channel_id: channel.id,
            guild_id: channel.guild_id,
            last_pin_timestamp: pinnedAt ?? null
        });
        return channel;
    };
    const pin = (request: ApiRequest): void => {
        const message = context.messageTo('pin', request, 'PinMessages');
        if (message.pinnedAt !== undefined) return;
        const channel = setPinned(message, new Date().toISOString());
        messages.postSystem({
            channel,
            author: world.caller.user,
            type: MessageType.ChannelPinnedMessage,
            reference: { type: MessageReferenceType.Default, channel_id: channel.id, message_id: message.data.id }
        });
    };
    const unpin = (request: ApiRequest): void => {
        const message = context.messageTo('pin', request, 'PinMessages');
        if (message.pinnedAt !== undefined) setPinned(message, undefined);
    };

    return [
        route('GET', PINS, (request) => {
            const limit = request.limit(PAGE);
            const before = Date.parse(request.queryParam('before') ?? '');
            const pinned = context
                .history(request)
                .flatMap((message) => (message.pinnedAt === undefined ? [] : [{ message, at: message.pinnedAt }]))
                .filter(({ at }) => Number.isNaN(before) || Date.parse(at) < before)
                // reversed first because two pins can have the same time
                .toReversed()
                .toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at));
            return {
                items: pinned
                    .slice(0, limit)
                    .map(({ message, at }) => ({ pinned_at: at, message: messages.view(message) })),
                has_more: pinned.length > limit
            };
        }),
        route('PUT', `${PINS}/:message`, pin),
        route('DELETE', `${PINS}/:message`, unpin)
    ];
}
