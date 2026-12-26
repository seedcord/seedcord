import { skillsIndex } from '@seedcord/ui/agents/skills';
import { SEEDCORD_SKILL } from '@seedcord/ui/agents/skills/seedcord';

export const dynamic = 'force-static';

export function GET(): Response {
    return Response.json(skillsIndex([SEEDCORD_SKILL]));
}
