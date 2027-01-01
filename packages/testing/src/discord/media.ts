import { posix } from 'node:path';

import { ComponentType } from 'discord-api-types/v10';
import { omit } from 'es-toolkit/object/omit';
import { pick } from 'es-toolkit/object/pick';

import { objectsIn, walkComponents } from './components';
import { REFERENCE } from './fileNames';
import { Refusal } from './Refusal';

import type { MessageComponent } from './components';
import type { APIAttachment, APIEmbed } from 'discord-api-types/v10';

// what "attachment://name" points at. undefined for a normal url
function referenced(url: string, files: readonly APIAttachment[]): { file: APIAttachment | undefined } | undefined {
    if (!url.startsWith(REFERENCE)) return undefined;
    const name = url.slice(REFERENCE.length);
    return { file: files.find(({ filename }) => filename === name) };
}

// Discord sends 0 here for a file that isn't a picture. the attachment itself doesn't have a width or height
function shownFile(file: APIAttachment): object {
    return { width: 0, height: 0, ...pick(file, ['url', 'proxy_url', 'width', 'height', 'content_type']) };
}

export function linkFiles(
    components: readonly MessageComponent[],
    files: readonly APIAttachment[],
    newId: () => string
): void {
    const refuse = (path: readonly string[], code: string, message: string): Refusal =>
        Refusal.invalidField(path.join('.'), code, message);

    for (const { component, path } of walkComponents(components)) {
        if (component.type !== ComponentType.File || component.file.url.startsWith(REFERENCE)) continue;
        const message = 'A file component only takes an attachment:// url.';
        throw refuse([...path, 'file', 'url'], 'UNFURLED_MEDIA_ITEM_MUST_USE_ATTACHMENT_PROTOCOL', message);
    }
    for (const { value, path } of objectsIn(components)) {
        if (!('url' in value) || typeof value.url !== 'string') continue;
        const reference = referenced(value.url, files);
        if (!reference) continue;
        const { file } = reference;
        if (!file) {
            const message = `The referenced attachment ("${value.url}") was not found`;
            throw refuse([...path, 'url'], 'UNFURLED_MEDIA_ITEM_REFERENCED_ATTACHMENT_NOT_FOUND', message);
        }
        Object.assign(value, { id: newId(), ...shownFile(file), attachment_id: file.id });
    }
    for (const { component } of walkComponents(components)) {
        if (component.type !== ComponentType.File) continue;
        const file = files.find(({ url }) => url === component.file.url);
        if (!file) continue;
        const { name: stem, ext } = posix.parse(file.filename);
        Object.assign(component, { name: `${file.title ?? stem}${ext}`, size: file.size });
    }
}

// Discord removes an embed's picture when the message doesn't have the picture's file
export function withLinkedFiles(embed: APIEmbed, files: readonly APIAttachment[]): APIEmbed {
    const { image, thumbnail, footer, author, ...rest } = embed;
    const linked = <Picture extends { readonly url: string }>(picture: Picture | undefined): Picture | undefined => {
        const reference = picture && referenced(picture.url, files);
        if (!reference) return picture;
        const { file } = reference;
        return file && { ...picture, ...shownFile(file) };
    };
    const withIcon = <Line extends { readonly icon_url?: string }>(line: Line): Line => {
        const reference = referenced(line.icon_url ?? '', files);
        if (!reference) return line;
        const { file } = reference;
        // justified: icon_url is optional in both of the embed's lines that have one
        const withoutIcon = omit(line, ['icon_url']) as Line;
        return { ...withoutIcon, ...(file && { icon_url: file.url, proxy_icon_url: file.proxy_url }) };
    };
    const [linkedImage, linkedThumbnail] = [linked(image), linked(thumbnail)];
    return {
        ...rest,
        ...(linkedImage && { image: linkedImage }),
        ...(linkedThumbnail && { thumbnail: linkedThumbnail }),
        ...(footer && { footer: withIcon(footer) }),
        ...(author && { author: withIcon(author) })
    };
}

// Discord only lists a file as an attachment when the message's embeds don't show it
export function listedFiles(embeds: readonly APIEmbed[], files: readonly APIAttachment[]): APIAttachment[] {
    const shown = new Set(
        embeds.flatMap(({ image, thumbnail, footer, author }) => [
            image?.url,
            thumbnail?.url,
            footer?.icon_url,
            author?.icon_url
        ])
    );
    return files.filter(({ url }) => !shown.has(url));
}
