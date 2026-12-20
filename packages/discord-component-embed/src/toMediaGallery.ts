import { WEB_SCHEMES, checkLength, checkOneOf, checkType, checkUrl } from './checks';
import { MediaGallery, MediaGalleryItem } from './components';
import { MAX_ITEMS_PER_GALLERY, MAX_MEDIA_DESCRIPTION_LENGTH, MAX_MEDIA_URL_LENGTH } from './limits';
import { childrenOf } from './tree';
import { THUMBNAIL_SIZE, TYPE } from './wire';

import type { Collector } from './collector';
import type { MediaGalleryProps, MediaProps, ThumbnailProps } from './components';
import type { Path } from './tree';
import type { APIMediaGalleryComponent, APIMediaGalleryItem, APIThumbnailComponent } from 'discord-api-types/v10';

export function toMediaGallery(
    { children }: MediaGalleryProps,
    path: Path,
    collector: Collector
): APIMediaGalleryComponent {
    return {
        type: TYPE.MediaGallery,
        items: collector.map(
            childrenOf(MediaGallery, path, children, [MediaGalleryItem], MAX_ITEMS_PER_GALLERY),
            (item) => toMedia(item.element.props as MediaProps, item.path)
        )
    };
}

export function toThumbnail({ size, ...media }: ThumbnailProps, path: Path): APIThumbnailComponent {
    checkOneOf('The <Thumbnail> size', size, THUMBNAIL_SIZE, path);
    return {
        type: TYPE.Thumbnail,
        ...toMedia(media, path),
        ...(size !== undefined && { size: THUMBNAIL_SIZE[size] })
    };
}

function toMedia({ url, description, spoiler }: MediaProps, path: Path): APIMediaGalleryItem {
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
