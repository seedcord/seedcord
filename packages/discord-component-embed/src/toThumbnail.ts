import { WEB_SCHEMES, checkLength, checkOneOf, checkType, checkUrl } from './checks';
import { MAX_MEDIA_DESCRIPTION_LENGTH, MAX_MEDIA_URL_LENGTH } from './limits';
import { THUMBNAIL_SIZE, TYPE } from './wire';

import type { MediaProps, ThumbnailProps } from './components';
import type { Path } from './tree';
import type { APIMediaGalleryItem, APIThumbnailComponent } from 'discord-api-types/v10';

export function toThumbnail({ size, ...media }: ThumbnailProps, path: Path): APIThumbnailComponent {
    checkOneOf('The <Thumbnail> size', size, THUMBNAIL_SIZE, path);
    return {
        type: TYPE.Thumbnail,
        ...toMedia(media, path),
        ...(size !== undefined && { size: THUMBNAIL_SIZE[size] })
    };
}

export function toMedia({ url, description, spoiler }: MediaProps, path: Path): APIMediaGalleryItem {
    checkUrl('The media url', url, WEB_SCHEMES, MAX_MEDIA_URL_LENGTH, path);
    checkType('The media description', description, 'string', path);
    checkType('The media spoiler', spoiler, 'boolean', path);
    if (description !== undefined) {
        checkLength('The media description', description, MAX_MEDIA_DESCRIPTION_LENGTH, path);
    }

    return {
        media: { url },
        ...(description !== undefined && { description }),
        ...(spoiler !== undefined && { spoiler })
    };
}
