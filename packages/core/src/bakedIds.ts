import type { LinkedCommands } from '#src/commands/linkCommands';
import type { ResolvedEmoji } from '#src/miscellaneous/ResolvedEmoji';

export const BAKED_IDS_KEY = 'seedcord:core:baked-ids';

// @seedcord/testing writes this in place of the ids. the bot then deploys its commands on the first request
export const IDS_FROM_DISCORD = 'from-discord';

export interface BakedIds {
    readonly publicKey: string;
    readonly emojis: Readonly<Record<string, Pick<ResolvedEmoji, 'name' | 'id' | 'animated'>>>;
    readonly commands: LinkedCommands['commands'];
    readonly contextMenus: LinkedCommands['contextMenus'];
}
