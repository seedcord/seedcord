import { GUIDE_URL, REPO_URL } from '@seedcord/ui';
import { agentRules } from '@seedcord/ui/agents/agents';

import { loadDocsCatalog } from '#lib/docs/catalog';
import { SITE_DESCRIPTION, SITE_NAME, canonicalUrl } from '#lib/site';

export const dynamic = 'force-static';

export async function GET(): Promise<Response> {
    const catalog = await loadDocsCatalog();

    // a page's markdown answers at its own url plus .md
    const packageLines = catalog.map((pkg) => {
        const latest = pkg.versions.find((version) => version.isLatest) ?? pkg.versions[0];
        const url = canonicalUrl(`/packages/${pkg.id}/${latest?.id ?? 'latest'}.md`);
        return `- [${pkg.label}](${url})`;
    });

    const body = [
        `# ${SITE_NAME}`,
        '',
        `> ${SITE_DESCRIPTION}`,
        '',
        ...agentRules('docs').map((rule) => `- ${rule}`),
        '',
        '## Packages',
        '',
        ...packageLines,
        '',
        '## Links',
        '',
        `- [Guide](${GUIDE_URL})`,
        `- [GitHub](${REPO_URL})`,
        ''
    ].join('\n');

    return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
