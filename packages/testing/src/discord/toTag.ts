import { DiscordSnowflake } from '@sapphire/snowflake';

import type { APIGuildForumTag, RESTPatchAPIChannelJSONBody } from 'discord-api-types/v10';

type NewTag = NonNullable<RESTPatchAPIChannelJSONBody['available_tags']>[number];

export function toTag({ id, name, moderated, emoji_id: emojiId, emoji_name: emojiName }: NewTag): APIGuildForumTag {
    return {
        id: id ?? String(DiscordSnowflake.generate()),
        name,
        moderated: moderated ?? false,
        emoji_id: emojiId ?? null,
        emoji_name: emojiName ?? null
    };
}
