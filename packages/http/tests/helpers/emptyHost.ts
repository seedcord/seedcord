import { PluginRegistry } from '@seedcord/core/internal';
import { HostPlugins } from '@seedcord/types/internal';

import type { ContributionHost } from '@seedcord/core/plugin';

export function emptyHost(): ContributionHost {
    return { [HostPlugins]: new PluginRegistry() };
}
