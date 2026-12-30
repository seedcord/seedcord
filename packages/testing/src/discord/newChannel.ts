import type { ChannelState } from './state';

export type ChannelFields = Partial<ChannelState> & Pick<ChannelState, 'type' | 'guild_id' | 'name'>;

const DEFAULT_BITRATE = 64_000;

export function newChannel(fields: ChannelFields & Pick<ChannelState, 'id'>): ChannelState {
    return {
        flags: 0,
        position: 0,
        permission_overwrites: [],
        topic: null,
        nsfw: false,
        parent_id: null,
        rate_limit_per_user: 0,
        last_message_id: null,
        bitrate: DEFAULT_BITRATE,
        user_limit: 0,
        available_tags: [],
        settings: {},
        ...fields
    };
}
