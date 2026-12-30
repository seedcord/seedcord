import { PluginHost } from '@seedcord/core/plugin';

// seedcord allows one bot at a time. an edge bot never shuts down to make room for the next one
export abstract class HostSlot extends PluginHost<'http', 'edge'> {
    public static free(): void {
        PluginHost.release();
    }
}
