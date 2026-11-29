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

export function replaceFirstPlugin(host: PluginHost<'gateway', 'server'>, Next: new (core: CoreBase) => Plugin): void {
    const [old] = host[HostPlugins].attachments;
    if (!old) throw new Error('attach a plugin before replacing it');
    replaceAttachment(host, rebuildAttachment(host, old, Next));
}
