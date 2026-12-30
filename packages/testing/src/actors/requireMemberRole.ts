import { requireUnmanaged } from '#src/discord/roles';
import { setupProblem } from '#src/setupProblem';
import { wrongValue } from '#src/wrongValue';

import { requireAccepted } from './requireAccepted';
import { requireRole } from './requireRole';
import { TestRole } from './TestRole';

import type { GuildState } from '#src/discord/state';

export function requireMemberRole(guild: GuildState, role: TestRole): void {
    if (!(role instanceof TestRole)) throw wrongValue('A role', 'one from guild.role() or guild.roles', role);
    requireRole(guild, role);
    // the @everyone role has the same id as its server
    if (role.id === guild.id) throw setupProblem('Nobody can add or remove @everyone because every member has it.');
    requireAccepted('this change', () => requireUnmanaged(role.data));
}
