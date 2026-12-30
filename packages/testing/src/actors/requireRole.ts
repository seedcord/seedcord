import { setupProblem } from '#src/setupProblem';

import type { GuildState } from '#src/discord/state';
import type { TestRole } from './TestRole';

export function requireRole({ name, roles }: GuildState, role: TestRole): void {
    if (roles.has(role.id)) return;
    throw setupProblem(`${name} doesn't have the role ${role.name}. Make it with guild.role().`);
}
