import { Fault, SlashHandler, SlashRoute } from '@seedcord/http';
import { ChannelType, Locale, Routes } from 'discord-api-types/v10';

import type {
    RESTGetAPIGuildChannelsResult,
    RESTPostAPIGuildForumThreadsJSONBody,
    RESTPostAPIChannelThreadsResult
} from 'discord-api-types/v10';

@SlashRoute('suggest')
export class SuggestHandler extends SlashHandler<'suggest'> {
    public async execute(): Promise<void> {
        await this.defer();
        const { guild_id: guildId, locale } = this.event;
        if (guildId === undefined) return;

        const channels = (await this.core.rest.get(Routes.guildChannels(guildId))) as RESTGetAPIGuildChannelsResult;
        const forum = channels.find(({ type }) => type === ChannelType.GuildForum);
        if (!forum) {
            const text =
                locale === Locale.French
                    ? 'Demandez un forum à un admin.'
                    : 'Ask an admin to make a forum for suggestions.';
            await this.followUp(text, { ephemeral: true });
            return;
        }
        const post: RESTPostAPIGuildForumThreadsJSONBody = {
            name: this.options.getString('idea'),
            message: { content: `Suggested by <@${this.user.id}>` }
        };
        const thread = await this.start(forum.id, post);
        await this.edit(`Posted in <#${thread.id}>`);
    }

    private async start(
        forumId: string,
        body: RESTPostAPIGuildForumThreadsJSONBody
    ): Promise<RESTPostAPIChannelThreadsResult> {
        try {
            return (await this.core.rest.post(Routes.threads(forumId), { body })) as RESTPostAPIChannelThreadsResult;
        } catch (error) {
            throw new Fault({ cause: error });
        }
    }
}
