import { agentSkillsIndex, SEEDCORD_SKILL } from '@seedcord/ui/agents';

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
    return Response.json(await agentSkillsIndex([SEEDCORD_SKILL]));
}
