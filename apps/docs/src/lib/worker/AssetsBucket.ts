import { HttpStatus } from '@seedcord/utils/internal/http';

import type { DocsBucket, DocsObject } from '#lib/worker/DocsWorker';

export interface AssetsBinding {
    fetch(request: Request): Promise<Response>;
}

export class AssetsBucket implements DocsBucket {
    constructor(private readonly assets: AssetsBinding) {}

    async get(key: string): Promise<DocsObject | null> {
        const response = await this.assets.fetch(new Request(`https://assets.local/${encodeURI(key)}`));
        if (response.status === HttpStatus.NotFound) return null;
        if (!response.ok) throw new Error(`the assets binding answered ${String(response.status)} for ${key}`);
        return { body: response.body ?? '', httpEtag: response.headers.get('etag') ?? '' };
    }
}
