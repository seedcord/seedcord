import { setupProblem } from '#src/setupProblem';

import type { GuildState, MemberState } from '#src/discord/state';
import type { APIUser } from 'discord-api-types/v10';

export function requireMember({ name, members }: GuildState, { id, username }: APIUser): MemberState {
    const member = members.get(id);
    if (!member) throw setupProblem(`${username} isn't in ${name}.`);
    return member;
}
