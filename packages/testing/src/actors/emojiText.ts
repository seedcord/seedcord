import { isTextOrHas, wrongArgument } from './wrongArgument';

/** `'👍'`, `'name:id'`, `'<:name:id>'`, or an object like discord.js's `Emoji`. */
export type EmojiInput = string | { readonly id: string | null; readonly name: string | null };

export function emojiText(input: EmojiInput): string {
    if (!isTextOrHas('name', input))
        throw wrongArgument('second', "an emoji, like '👍' or one from guild.emoji()", input);
    if (typeof input === 'string') return input.replace(/^<a?:(\w+:\d+)>$/, '$1');
    const { id, name } = input;
    return id === null ? String(name) : `${String(name)}:${id}`;
}
