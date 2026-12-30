const EMOJI = /^\p{RGI_Emoji}$/v;
const EMOJI_STYLE = '\uFE0F';

export const UNKNOWN_EMOJI_HINT =
    'If your bot can use this emoji on Discord, add it to the test with guild.emoji(name, { id }).';

// Discord also takes an emoji like ❤ without U+FE0F at the end
export function isUnicodeEmoji(text: string): boolean {
    return EMOJI.test(text) || EMOJI.test(`${text}${EMOJI_STYLE}`);
}

// discord.js writes an animated emoji as a:name:id. Discord also accepts name:id for it
export function emojiKey(text: string): string {
    return text.replace(/^a:/, '');
}

// Discord writes a custom emoji as name:id in a url
export function emojiOf(key: string): { id: string | null; name: string } {
    const [, name = key, id = null] = /^(\w+):(\d+)$/.exec(key) ?? [];
    return { id, name };
}
