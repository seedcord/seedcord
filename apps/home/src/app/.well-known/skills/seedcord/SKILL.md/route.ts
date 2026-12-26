import { SEEDCORD_SKILL, skillResponse } from '@seedcord/ui/agents';

export const dynamic = 'force-static';

export function GET(): Response {
    return skillResponse(SEEDCORD_SKILL);
}
