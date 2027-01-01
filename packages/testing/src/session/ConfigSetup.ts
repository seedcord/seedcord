import {
    CommandMetadataKey,
    expectedEmojis,
    GLOBAL_ID,
    isCommandClass,
    resolveDeployTarget,
    scopeIdsOf
} from '@seedcord/core/internal';
import { FolderExports } from '@seedcord/core/plugin';
import { Logger } from '@seedcord/logger';
import { noop } from 'es-toolkit/function/noop';

import type { GuildState } from '#src/discord/state';
import type { World } from '#src/discord/World';
import type { CoreBase } from '@seedcord/core';
import type { CommandMeta } from '@seedcord/core/internal';

// adds the servers and emojis that the bot's config and commands list. without them the bot wouldn't start
export class ConfigSetup {
    private readonly unclaimed = new Set<string>();

    constructor(
        private readonly bot: CoreBase,
        private readonly world: World
    ) {}

    // don't add commandGuildIds() here, otherwise a test's first server could be one that only a single command uses
    public nextGuildId(): string | undefined {
        return this.missing(this.configGuildIds())[0];
    }

    public async addMissing(): Promise<void> {
        for (const id of this.missing([...this.configGuildIds(), ...(await this.commandGuildIds())])) {
            this.world.addGuild(`Server ${id}`, id);
            this.unclaimed.add(id);
        }
        for (const emoji of await expectedEmojis(this.bot.config.bot.emojis)) {
            const owner = emoji.kind === 'guild' ? emoji.guildId : this.world.applicationId;
            const exists = this.world.emojis.of(owner).some(({ name }) => name === emoji.name);
            if (!exists) this.world.addEmoji(owner, { name: emoji.name });
        }
    }

    public claim(guildId: string): GuildState | undefined {
        return this.unclaimed.delete(guildId) ? this.world.guild(guildId) : undefined;
    }

    private missing(guildIds: readonly string[]): string[] {
        return [...new Set(guildIds)].filter((id) => !this.world.guilds.has(id));
    }

    private configGuildIds(): string[] {
        const { commands, emojis = {} } = this.bot.config.bot;
        const emojiGuilds = Object.values(emojis).flatMap((emoji) => (typeof emoji === 'string' ? [] : [emoji[1]]));
        return [...(commands?.guilds ?? []), ...emojiGuilds];
    }

    private async commandGuildIds(): Promise<string[]> {
        const { path: dir, guilds = [] } = this.bot.config.bot.commands ?? {};
        const commands = new FolderExports({
            dir,
            is: isCommandClass,
            register: noop,
            unregister: noop,
            logger: new Logger('Commands'),
            host: this.bot
        });
        // scan() doesn't construct the commands. otherwise a constructor that reads an emoji would throw because the
        // bot only gets its emojis while it starts
        const classes = await commands.scan();
        return classes
            .flatMap((Command) => {
                // justified: isCommandClass checks that the class has this metadata
                const meta = Reflect.getMetadata(CommandMetadataKey, Command) as CommandMeta;
                return scopeIdsOf(resolveDeployTarget(meta, guilds, Command.name));
            })
            .filter((id) => id !== GLOBAL_ID);
    }
}
