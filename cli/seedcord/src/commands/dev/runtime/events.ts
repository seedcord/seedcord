import type { ChangeNeeds } from '#ui/stores/changeNeeds';
import type { SeedcordFrameworkEvents } from '@seedcord/types/internal';

export type DevEvent =
    | { type: 'change-needs'; needs: ChangeNeeds }
    | { type: 'command-update-prompt'; files: string[] }
    | { type: 'discord-endpoints'; endpoints: SeedcordFrameworkEvents['seedcord:discord-endpoints'] }
    | { type: 'progress'; status: string };

export type DevEventHandler = (event: DevEvent) => void;
