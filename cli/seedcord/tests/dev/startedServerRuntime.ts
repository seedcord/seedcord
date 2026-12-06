import { ServerDevRuntime } from '#commands/dev/runtime/ServerDevRuntime';

import { devContextFor } from './devConfigFor';

import type { DevRuntimeConfig, DevRuntimeContext } from '#commands/dev/runtime/DevRuntime';
import type { ResolvedServerTarget } from '#core/config/schema';

export function serverRuntimeFor(config: DevRuntimeConfig<ResolvedServerTarget>): {
    runtime: ServerDevRuntime;
    context: DevRuntimeContext;
} {
    return { runtime: new ServerDevRuntime(config), context: devContextFor(config) };
}

// the caller stops the runtime by holding it in an `await using` declaration
export async function startedServerRuntime(
    config: DevRuntimeConfig<ResolvedServerTarget>,
    listener: Pick<DevRuntimeContext, 'onEvent'> = {}
): Promise<ServerDevRuntime> {
    const { runtime, context } = serverRuntimeFor(config);
    await runtime.start({ ...context, ...listener });
    return runtime;
}
