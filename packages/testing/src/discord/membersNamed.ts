import { Snowflake } from '@sapphire/snowflake';

import type { GuildState, MemberState } from './state';

export function membersNamed({ members }: GuildState, query: string): MemberState[] {
    const start = query.toLowerCase();
    return members
        .values()
        .filter(({ user, nick }) =>
            [user.username, user.global_name, nick].some((name) => name?.toLowerCase().startsWith(start))
        )
        .toArray()
        .toSorted((left, right) => Snowflake.compare(left.user.id, right.user.id));
}
