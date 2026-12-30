import { setupProblem } from '#src/setupProblem';

import type { ChannelState } from '#src/discord/state';
import type { World } from '#src/discord/World';

export function requireChannel({ channels }: World, { id, name }: ChannelState): void {
    if (!channels.has(id)) throw setupProblem(`Someone deleted #${name}.`);
}
