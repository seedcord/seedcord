import { HostPlugins } from '@seedcord/types/internal';

import { Plugin } from '#src/plugin/Plugin';
import { rebuildAttachment, replaceAttachment } from '#src/plugin/PluginHost';

import type { CoreBase } from '#interfaces/CoreBase';
import type { PluginHost } from '#src/plugin/PluginHost';
import type { ContributedClass } from '@seedcord/types';

export function contributing(...classes: ContributedClass[]): new (core: CoreBase) => Plugin {
    return class extends Plugin {
        public override readonly contributes = classes;
    };
}

type Host = PluginHost<'gateway', 'server'>;
type PluginClass = new (core: CoreBase) => Plugin;

export function replacePlugin(host: Host, key: string, Next: PluginClass): void {
    const old = host[HostPlugins].attachments.find((attachment) => attachment.key === key);
    if (!old) throw new Error(`attach a plugin at ${key} before replacing it`);
    replaceAttachment(host, rebuildAttachment(host, old, Next));
}
