import { SEEDCORD_SKILL, skillsIndex } from '@seedcord/ui/agents';

export const dynamic = 'force-static';

export function GET(): Response {
    return Response.json(skillsIndex([SEEDCORD_SKILL]));
}
