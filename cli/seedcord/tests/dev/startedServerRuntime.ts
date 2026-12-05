import { onTestFinished } from 'vite-plus/test';

import { ServerDevRuntime } from '#commands/dev/runtime/ServerDevRuntime';

import { devContextFor } from './devConfigFor';

import type { DevRuntimeConfig } from '#commands/dev/runtime/DevRuntime';
import type { ResolvedServerTarget } from '#core/config/schema';

export async function startedServerRuntime(config: DevRuntimeConfig<ResolvedServerTarget>): Promise<ServerDevRuntime> {
    const runtime = new ServerDevRuntime(config);
    onTestFinished(() => runtime.stop());
    await runtime.start(devContextFor(config));
    return runtime;
}
