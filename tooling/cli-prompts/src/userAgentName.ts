import { getUserAgent } from 'package-manager-detector/detect';

import type { Agent, AgentName } from 'package-manager-detector';

// getUserAgent returns yarn@berry for yarn 2+. without this a caller would run a `yarn@berry` binary
const VARIANT_BINARY = { 'yarn@berry': 'yarn', 'pnpm@6': 'pnpm', 'pnpm-rush': 'pnpm' } as const satisfies Partial<
    Record<Agent, AgentName>
>;

function isVariant(agent: Agent): agent is keyof typeof VARIANT_BINARY {
    return Object.hasOwn(VARIANT_BINARY, agent);
}

// the package manager that ran this process, or null when it didn't set npm_config_user_agent
export function userAgentName(): AgentName | null {
    const agent = getUserAgent();
    if (agent === null) return null;
    return isVariant(agent) ? VARIANT_BINARY[agent] : agent;
}
