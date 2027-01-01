import { posixRelative } from '@seedcord/utils/internal';
import { pick } from 'es-toolkit/object/pick';

import type { EmojiState } from '#commands/emojis/readEmojis';
import type { EmojiFile } from '@seedcord/utils/internal';

// these types list each field so a change to EmojiFile or EmojiDiff doesn't change what scripts parse
interface ListedFile {
    name: string;
    key: string;
    file: string;
    mime: string;
}

interface UploadedFile extends ListedFile {
    id: string;
}

interface DiscordEmoji {
    name: string;
    id: string;
}

interface ListingJson {
    application: DiscordEmoji;
    folder: string;
    uploaded: UploadedFile[];
    notUploaded: ListedFile[];
    onlyOnDiscord: DiscordEmoji[];
}

export function listingJson({ session, configDir, folder, diff }: EmojiState): ListingJson {
    const listed = (emoji: EmojiFile): ListedFile => ({
        ...pick(emoji, ['name', 'key', 'mime']),
        file: posixRelative(folder, emoji.file)
    });
    return {
        application: pick(session.app, ['name', 'id']),
        folder: posixRelative(configDir, folder),
        uploaded: diff.uploaded.map(({ file, emoji }) => ({ ...listed(file), id: emoji.id })),
        notUploaded: diff.missing.map(listed),
        onlyOnDiscord: diff.onlyOnDiscord.map((emoji) => pick(emoji, ['name', 'id']))
    };
}
