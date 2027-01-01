import { ENVIRONMENT_KEYS, merge, PortableSource } from 'envapt';

import type { Envapter, Source } from 'envapt';

export function bindEnv(envapter: typeof Envapter, source: Source, directory?: string): Disposable {
    const previousSource = envapter.source;
    const previousBaseDir = previousSource.supportsFiles ? envapter.baseDir : undefined;
    using cleanup = new DisposableStack();
    cleanup.defer(() => {
        envapter.useSource(previousSource);
        if (previousSource.supportsFiles) envapter.baseDir = previousBaseDir;
    });
    if (previousSource.supportsFiles && directory !== undefined) envapter.baseDir = directory;
    envapter.useSource(source);
    return cleanup.move();
}

interface ViteEnvOptions {
    bindings?: Record<string, unknown>;
    directory?: string | undefined;
}

export function bindViteEnv(
    envapter: typeof Envapter,
    vite: Record<string, unknown> & { MODE: string },
    { bindings, directory }: ViteEnvOptions = {}
): Disposable {
    // vite has alrdy applied envPrefix to the exposed user vars
    const { MODE: mode, BASE_URL: _baseUrl, DEV: _dev, PROD: _prod, SSR: _ssr, ...values } = vite;
    const runtime = bindings === undefined ? envapter.source : new PortableSource(bindings);
    const source = merge(runtime, new PortableSource(values));
    const binding = bindEnv(envapter, source, directory);
    // check first because envapt picks its .env files before it reads a mode from them.
    // otherwise a bot with ENV=development in .env would load .env.production
    if (!ENVIRONMENT_KEYS.some((key) => envapter.has(key))) {
        envapter.useSource(merge((key) => (key === 'MODE' ? mode : undefined), source));
    }
    return binding;
}
