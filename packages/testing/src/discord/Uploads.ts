import { isUtf8 } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import { posix } from 'node:path';

import { HttpStatus } from '@seedcord/utils/internal/http';
import { RESTJSONErrorCodes } from 'discord-api-types/v10';
import { sum } from 'es-toolkit/math/sum';
import { pick } from 'es-toolkit/object/pick';

import { contentTypeOf } from './contentTypeOf';
import { cleanFileName } from './fileNames';
import { readImage } from './images';
import { tooLong } from './limits';
import { Refusal } from './Refusal';

import type { UploadedFile } from './ApiRequest';
import type { ChannelState } from './state';
import type { APIAttachment, RESTPostAPIChannelMessageJSONBody } from 'discord-api-types/v10';

const MAX_FILES = 10;
const MIB = 1024 * 1024;
export const MAX_FILE_BYTES = 20 * MIB; // higher in a server with enough boosts
const MAX_REQUEST_MIB = 25;
const SIGNATURE = ['ex', 'is', 'hm'];
const SIGNATURE_BYTES = 32;
const SIGNED_FOR_SECONDS = 24 * 60 * 60;
const HEX = 16;

interface Contents {
    readonly size: Pick<APIAttachment, 'width' | 'height'>;
    readonly isText: boolean;
}

interface Stored {
    readonly file: File;
    readonly type: string | undefined;
    readonly signature: URLSearchParams;
}

// Discord's CDN serves an uploaded file at its url
export class Uploads {
    private readonly byPath = new Map<string, Stored>();
    private readonly contents = new WeakMap<File, Contents>();

    constructor(private readonly newId: () => string) {}

    // only checks the signature because the CDN also accepts other parameters, like width and height
    public at({ pathname, searchParams }: URL): Stored | undefined {
        const found = this.byPath.get(pathname);
        const isSigned = SIGNATURE.every((name) => searchParams.get(name) === found?.signature.get(name));
        return isSigned ? found : undefined;
    }

    // call this before add() because reading a file is async
    public async read(values: readonly unknown[]): Promise<void> {
        const files = values.filter((value) => value instanceof File);
        await Promise.all(
            files.map(async (file) => {
                const bytes = await file.bytes();
                const image = readImage(bytes);
                this.contents.set(file, { size: image ? pick(image, ['width', 'height']) : {}, isText: isUtf8(bytes) });
            })
        );
    }

    public add(channel: ChannelState, file: File, sentName = file.name): APIAttachment {
        const id = this.newId();
        const filename = cleanFileName(sentName);
        // justified: every caller calls read() first
        const { size, isText } = this.contents.get(file) as Contents;
        const type = contentTypeOf(filename, isText);
        const path = `/attachments/${channel.id}/${id}/${filename}`;
        const signature = newSignature();
        this.byPath.set(path, { file, type, signature });
        const signed = `${path}?${signature.toString()}&`;
        return {
            id,
            filename,
            size: file.size,
            url: `https://cdn.discordapp.com${signed}`,
            proxy_url: `https://media.discordapp.net${signed}`,
            ...(type?.startsWith('image/') && size),
            ...(type !== undefined && { content_type: type }),
            // Discord shows the old name as the title of a renamed file
            ...(filename !== file.name && { title: posix.parse(file.name).name.trim() })
        };
    }

    public addAll(
        channel: ChannelState,
        files: readonly UploadedFile[],
        listed: RESTPostAPIChannelMessageJSONBody['attachments'] | null
    ): APIAttachment[] {
        if (files.length > MAX_FILES) throw Refusal.outsideLimit('attachments', tooLong(MAX_FILES));
        requireSmallEnough(files);
        return files.map(({ index, file }) => {
            const { filename, description } = listed?.find(({ id }) => String(id) === index) ?? {};
            return {
                ...this.add(channel, file, filename),
                ...(description && { description })
            };
        });
    }
}

function newSignature(): URLSearchParams {
    const now = Math.floor(Date.now() / 1000);
    const hm = randomBytes(SIGNATURE_BYTES).toString('hex');
    return new URLSearchParams({ ex: (now + SIGNED_FOR_SECONDS).toString(HEX), is: now.toString(HEX), hm });
}

function requireSmallEnough(files: readonly UploadedFile[]): void {
    const sizes = files.map(({ file }) => file.size);
    if (sizes.every((size) => size <= MAX_FILE_BYTES) && sum(sizes) <= MAX_REQUEST_MIB * MIB) return;
    const code = RESTJSONErrorCodes.RequestEntityTooLarge;
    throw new Refusal(HttpStatus.ContentTooLarge, code, 'Request entity too large');
}
