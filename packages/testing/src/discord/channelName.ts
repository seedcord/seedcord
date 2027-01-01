import { ChannelType } from 'discord-api-types/v10';
import { trim } from 'es-toolkit/string/trim';

const DASHED: ReadonlySet<ChannelType> = new Set([
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildForum,
    ChannelType.GuildMedia
]);

const PUNCTUATION = /[!-,./:-@[-^`{-}]/g;

export function channelName(type: ChannelType, name: string): string {
    if (!DASHED.has(type)) return name;
    // keep the trim above the punctuation because Discord turns "a !" into "a-"
    const dashed = trim(name.toLowerCase().replaceAll(/[\s~]/g, '-'), '-');
    return dashed.replaceAll(PUNCTUATION, '').replaceAll(/-+/g, '-') || '-';
}
