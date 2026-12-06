import { EdgeDevRuntime } from './EdgeDevRuntime';
import { ServerDevRuntime } from './ServerDevRuntime';

import type { ResolvedSeedcordConfig } from '#core/config/schema';
import type { DevRuntime } from './DevRuntime';

export function devRuntimeFor(config: ResolvedSeedcordConfig): DevRuntime {
    const { target } = config;
    // the spread rebuilds config around the narrowed target because TypeScript doesn't narrow config from config.target
    return target.kind === 'edge'
        ? new EdgeDevRuntime({ ...config, target })
        : new ServerDevRuntime({ ...config, target });
}
