import { expectedEmojis } from '@seedcord/core/internal';

import type { World } from '#src/discord/World';
import type { CoreBase } from '@seedcord/core';

type BotConfig = CoreBase['config']['bot'];

// adds the servers and emojis that the bot's config lists. without them the bot wouldn't start
export class ConfigSetup {
    constructor(
        private readonly config: Pick<BotConfig, 'commands' | 'emojis'>,
        private readonly world: World
    ) {}

    public nextGuildId(): string | undefined {
        return this.guildIds().find((id) => !this.world.guilds.has(id));
    }

    public async addMissing(): Promise<void> {
        for (let id = this.nextGuildId(); id !== undefined; id = this.nextGuildId()) {
            this.world.addGuild(`Server ${id}`, id);
        }
        for (const emoji of await expectedEmojis(this.config.emojis)) {
            const owner = emoji.kind === 'guild' ? emoji.guildId : this.world.applicationId;
            const exists = this.world.emojis.of(owner).some(({ name }) => name === emoji.name);
            if (!exists) this.world.addEmoji(owner, { name: emoji.name });
        }
    }

    private guildIds(): string[] {
        const { commands, emojis = {} } = this.config;
        const emojiGuilds = Object.values(emojis).flatMap((emoji) => (typeof emoji === 'string' ? [] : [emoji[1]]));
        return [...(commands?.guilds ?? []), ...emojiGuilds];
    }
}
