import { forEachAsync } from 'es-toolkit/array/forEachAsync';

import { PREVIEW_APPS, PreviewSite } from '#src/preview/PreviewSite';

import type { CloudflareApi } from '#src/lib/CloudflareApi';
import type { GitHubApi } from '#src/lib/GitHubApi';

export class PreviewCleanup {
    constructor(
        private readonly github: GitHubApi,
        private readonly cloudflare: CloudflareApi,
        private readonly accountId: string,
        private readonly site: PreviewSite
    ) {}

    async run(): Promise<void> {
        await forEachAsync(PREVIEW_APPS, async ({ name }) => {
            const worker = this.site.worker(name);
            await this.cloudflare.delete(
                `deleting ${worker}`,
                `/accounts/${this.accountId}/workers/scripts/${worker}?force=true`
            );
        });

        const deployments = await this.github.deploymentUrls(PreviewSite.ENVIRONMENT);
        const own = deployments.filter(({ url }) => url !== undefined && URL.parse(url)?.host === this.site.host);
        await forEachAsync(own, ({ id }) => this.github.deleteDeployment(id));
    }
}
