import { HttpStatus } from '@seedcord/utils/internal/http';
import { GatewayDispatchEvents, RESTJSONErrorCodes } from 'discord-api-types/v10';

import { emojiOf, isUnicodeEmoji, UNKNOWN_EMOJI_HINT } from './emojis';
import { memberPayload } from './payloads';
import { Refusal } from './Refusal';

import type { MessageState } from './state';
import type { World } from './World';
import type { APIReaction } from 'discord-api-types/v10';

const MAX_REACTIONS = 20;

export class Reactions {
    constructor(private readonly world: World) {}

    public add(message: MessageState, emoji: string, userId: string): void {
        if (!message.reactions.has(emoji)) this.requireNew(message, emoji, userId);
        const users = message.reactions.get(emoji) ?? new Set();
        if (users.has(userId)) return;
        message.reactions.set(emoji, users.add(userId));
        this.sync(message);
        const member = this.world.guildOf(this.world.channel(message.data.channel_id))?.members.get(userId);
        this.world.emit(GatewayDispatchEvents.MessageReactionAdd, {
            ...this.event(message, emoji, userId),
            ...(member && { member: memberPayload(member) })
        });
    }

    private requireNew({ reactions }: MessageState, emoji: string, userId: string): void {
        const { id, name } = emojiOf(emoji);
        // a user can have emojis from servers that the bot isn't in
        const isKnown = id === null ? isUnicodeEmoji(name) : userId !== this.world.bot.id || this.world.emojis.has(id);
        if (!isKnown) {
            const detail = id === null ? {} : { hint: UNKNOWN_EMOJI_HINT };
            throw new Refusal(HttpStatus.BadRequest, RESTJSONErrorCodes.UnknownEmoji, 'Unknown Emoji', detail);
        }
        if (reactions.size < MAX_REACTIONS) return;
        const code = RESTJSONErrorCodes.MaximumNumberOfReactionsReached;
        throw Refusal.tooMany(code, 'reactions', MAX_REACTIONS, HttpStatus.Forbidden);
    }

    public remove(message: MessageState, emoji: string, userId: string): void {
        const users = message.reactions.get(emoji);
        if (!users?.delete(userId)) return;
        if (users.size === 0) message.reactions.delete(emoji);
        this.sync(message);
        this.world.emit(GatewayDispatchEvents.MessageReactionRemove, this.event(message, emoji, userId));
    }

    public removeEmoji(message: MessageState, emoji: string): void {
        message.reactions.delete(emoji);
        this.sync(message);
        this.world.emit(GatewayDispatchEvents.MessageReactionRemoveEmoji, {
            ...this.place(message),
            emoji: this.show(emoji)
        });
    }

    public removeAll(message: MessageState): void {
        message.reactions.clear();
        this.sync(message);
        this.world.emit(GatewayDispatchEvents.MessageReactionRemoveAll, this.place(message));
    }

    private sync(message: MessageState): void {
        const reactions = [...message.reactions].map(([emoji, users]): APIReaction => ({
            count: users.size,
            count_details: { burst: 0, normal: users.size },
            me: users.has(this.world.bot.id),
            me_burst: false,
            emoji: this.show(emoji),
            burst_colors: []
        }));
        if (reactions.length > 0) message.data.reactions = reactions;
        else delete message.data.reactions;
    }

    private show(emoji: string): APIReaction['emoji'] {
        const shown = emojiOf(emoji);
        const isAnimated = shown.id !== null && this.world.emojis.get(shown.id)?.animated === true;
        return { ...shown, ...(isAnimated && { animated: true }) };
    }

    private place({ data }: MessageState): object {
        const { guild_id: guildId } = this.world.channel(data.channel_id);
        return { channel_id: data.channel_id, message_id: data.id, guild_id: guildId };
    }

    private event(message: MessageState, emoji: string, userId: string): object {
        return {
            ...this.place(message),
            user_id: userId,
            emoji: this.show(emoji),
            burst: false,
            type: 0,
            message_author_id: message.data.author.id
        };
    }
}
