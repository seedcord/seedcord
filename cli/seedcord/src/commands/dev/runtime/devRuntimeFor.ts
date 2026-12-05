import { EdgeDevRuntime } from './EdgeDevRuntime';
import { ServerDevRuntime } from './ServerDevRuntime';

import type { ResolvedSeedcordConfig } from '#core/config/schema';
import type { DevRuntime } from './DevRuntime';

export function devRuntimeFor(config: ResolvedSeedcordConfig): DevRuntime {
    // TypeScript doesn't narrow config through config.target. the spread gives each runtime its own target type
    const { target } = config;
    return target.kind === 'edge'
        ? new EdgeDevRuntime({ ...config, target })
        : new ServerDevRuntime({ ...config, target });
}
