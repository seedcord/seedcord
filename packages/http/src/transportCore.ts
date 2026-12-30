import type { Core } from '#interfaces/Core';

declare module '@seedcord/core/internal' {
    interface TransportCores {
        http: Core;
    }
}
