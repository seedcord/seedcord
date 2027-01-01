import { imageSize } from 'image-size';

type ImageInfo = ReturnType<typeof imageSize>;

const DATA_URI = /^data:[^,]+;base64,/;
// https://docs.discord.com/developers/resources/emoji#emoji-formats
const ACCEPTED = ['png', 'jpg', 'gif', 'webp', 'avif'];
export const ACCEPTED_HINT = `The image has to be one of these types: ${ACCEPTED.join(', ')}.`;
const ANIMATED_AVIF = 'avis'; // image-size has its own type for it

export function bytesIn(dataUri: string): Buffer | undefined {
    const [prefix] = DATA_URI.exec(dataUri) ?? [];
    return prefix === undefined ? undefined : Buffer.from(dataUri.slice(prefix.length), 'base64');
}

export function readImage(bytes: Uint8Array): ImageInfo | undefined {
    try {
        return imageSize(bytes);
    } catch {
        // the file isn't an image
        return undefined;
    }
}

export function isAccepted(bytes: Uint8Array): boolean {
    const type = readImage(bytes)?.type;
    return type !== undefined && [...ACCEPTED, ANIMATED_AVIF].includes(type);
}
