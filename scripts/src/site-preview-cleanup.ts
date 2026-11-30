import { Converters, Envapter } from 'envapt';

import { CloudflareApi } from '#src/lib/CloudflareApi';
import { GitHubApi } from '#src/lib/GitHubApi';
import { PreviewCleanup } from '#src/preview/PreviewCleanup';
import { PreviewSite } from '#src/preview/PreviewSite';

Envapter.strict = true;

const env = Envapter.getRequiredAll({
    GITHUB_REPOSITORY: Converters.String,
    GITHUB_TOKEN: Converters.String,
    PR_NUMBER: Converters.Integer,
    CLOUDFLARE_API_TOKEN: Converters.String,
    CLOUDFLARE_ACCOUNT_ID: Converters.String
});

await new PreviewCleanup(
    new GitHubApi(env.GITHUB_REPOSITORY, env.GITHUB_TOKEN),
    new CloudflareApi(env.CLOUDFLARE_API_TOKEN),
    env.CLOUDFLARE_ACCOUNT_ID,
    new PreviewSite(env.PR_NUMBER)
).run();
