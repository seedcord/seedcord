import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';

/**
 * A privileged intent that changes what an http bot gets from Discord. `GuildPresences` isn't here because it only
 * adds events that an http bot never gets.
 */
export type PrivilegedIntent = 'GuildMembers' | 'MessageContent';

export interface BotProject {
    // runs the bot file again and returns its default export. everything it imports runs once
    load(): Promise<unknown>;
    readonly logs: boolean;
    // only for http. a gateway bot has them in its client options
    readonly privilegedIntents: readonly PrivilegedIntent[];
}

let current: BotProject | undefined;

// the setup file calls this before each test file
export function setBotProject(project: BotProject): void {
    current = project;
}

export function botProject(): BotProject {
    if (!current) throw new SeedcordError(SeedcordErrorCode.TestingPluginMissing);
    return current;
}
