import { onTestFinished } from 'vite-plus/test';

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

export async function startedServerRuntime(
    config: DevRuntimeConfig<ResolvedServerTarget>,
    listener: Pick<DevRuntimeContext, 'onEvent'> = {}
): Promise<ServerDevRuntime> {
    const { runtime, context } = serverRuntimeFor(config);
    onTestFinished(() => runtime.stop());
    await runtime.start({ ...context, ...listener });
    return runtime;
}
