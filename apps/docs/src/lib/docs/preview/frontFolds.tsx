import { codeBlock, textFold } from '@seedcord/ui/cards/LinkPreview';
import { GUIDE } from '@seedcord/ui/site/sites';
import { TextDisplay } from 'discord-component-embed';

import { canonicalUrl, latestPackagePath } from '#lib/site';

import { codeNames } from './discordMarkdown';

import type { DocsCatalog, PackageCatalogEntry } from '#lib/docs/types';
import type { PreviewFold } from '@seedcord/ui/cards/LinkPreview';

const START_FOLD: PreviewFold = {
    label: 'Start a new bot',
    content: (
        <>
            <TextDisplay>{codeBlock('pnpm create seedcord', 'sh')}</TextDisplay>
            <TextDisplay>
                {`It asks if you want a [gateway or an http bot](${GUIDE.at('/gateway-or-http/')}) and installs the right packages.`}
            </TextDisplay>
        </>
    )
};

const FRAMEWORK = 'Framework';
const PLUGINS = 'Plugins';
const STANDALONE = 'Use them without seedcord';
const REST = 'The rest';

const GROUP_OF: Readonly<Record<string, string>> = {
    seedcord: FRAMEWORK,
    gateway: FRAMEWORK,
    http: FRAMEWORK,
    core: FRAMEWORK,
    'discord-component-embed': STANDALONE,
    'eslint-plugin-discordjs': STANDALONE,
    'custom-id': STANDALONE,
    'event-emitter': STANDALONE
};

const groupOf = ({ id, workspace }: PackageCatalogEntry): string =>
    GROUP_OF[id] ?? (workspace === 'plugins' ? PLUGINS : REST);

const packageLink = ({ label, manifestName }: PackageCatalogEntry): string =>
    `- [${label}](${canonicalUrl(latestPackagePath(manifestName))})`;

// shows a description up to its first comma because four whole ones don't fit in the card
const describedLink = (entry: PackageCatalogEntry): string =>
    `${packageLink(entry)}\n  -# ${entry.description.replace(/,.*|\.$/, '')}`;

const packageLines = (entries: readonly PackageCatalogEntry[], line: (entry: PackageCatalogEntry) => string): string =>
    entries.map(line).join('\n');

/** Fold sets for the front page's card, biggest first. Only the first one describes packages. */
export function frontFolds(catalog: DocsCatalog): PreviewFold[][] {
    const groups = Map.groupBy(catalog, groupOf);
    const entriesOf = (group: string): PackageCatalogEntry[] => groups.get(group) ?? [];
    return [describedLink, packageLink].map((standaloneLine) => {
        const texts = {
            [FRAMEWORK]: packageLines(entriesOf(FRAMEWORK), packageLink),
            [PLUGINS]: packageLines(entriesOf(PLUGINS), packageLink),
            [STANDALONE]: packageLines(entriesOf(STANDALONE), standaloneLine),
            [REST]: codeNames(entriesOf(REST).map(({ label }) => label))
        };
        const folds = Object.entries(texts).reduce<PreviewFold[]>((shown, [label, text]) => {
            // the text is empty when DOCS_PACKAGES doesn't list any package of the group
            if (text !== '') shown.push(textFold(label, text));
            return shown;
        }, []);
        return [START_FOLD, ...folds];
    });
}
