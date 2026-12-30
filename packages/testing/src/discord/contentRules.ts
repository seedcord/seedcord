import { paint } from '@seedcord/errors';
import { HttpStatus } from '@seedcord/utils/internal/http';
import { MessageReferenceType, RESTJSONErrorCodes } from 'discord-api-types/v10';

import { Refusal } from './Refusal';
import { isComponentsV2 } from './schemas/message';

import type { UploadedFile } from './ApiRequest';
import type { PermissionName } from './permissions';
import type { APIMessage, RESTPostAPIChannelMessageJSONBody } from 'discord-api-types/v10';

// discord-api-types doesn't have these codes
const FORWARD_CODES = { notFound: 160_008, withContent: 160_011 };

export type Reference = NonNullable<RESTPostAPIChannelMessageJSONBody['message_reference']>;

export function contentPermissions(
    { poll, embeds, message_reference: reference, tts }: RESTPostAPIChannelMessageJSONBody,
    files: readonly UploadedFile[]
): PermissionName[] {
    const needs: PermissionName[] = [];
    if (poll) needs.push('SendPolls');
    if (embeds?.length) needs.push('EmbedLinks');
    if (files.length > 0) needs.push('AttachFiles');
    if (reference) needs.push('ReadMessageHistory');
    if (tts) needs.push('SendTTSMessages');
    return needs;
}

export function isForward(reference: Pick<Reference, 'type'> | undefined): boolean {
    return reference?.type === MessageReferenceType.Forward;
}

export function requireForwardSource(reference: Reference): void {
    if (!isForward(reference) || reference.channel_id) return;
    throw new Refusal(HttpStatus.NotFound, FORWARD_CODES.notFound, 'Message could not be found', {
        hint: "A forward needs the id of the message's channel as channel_id, even in the same channel."
    });
}

export function requireOnlyForward(
    { content, embeds, components, poll }: RESTPostAPIChannelMessageJSONBody,
    files: readonly UploadedFile[]
): void {
    if (!content && !poll && [embeds, components, files].every((list) => !list?.length)) return;
    const problem = 'Forward messages cannot have additional content';
    throw new Refusal(HttpStatus.BadRequest, FORWARD_CODES.withContent, problem);
}

export function refuseStickers({ sticker_ids: ids }: RESTPostAPIChannelMessageJSONBody): void {
    if (!ids?.length) return;
    throw new Refusal(HttpStatus.BadRequest, RESTJSONErrorCodes.InvalidStickerSent, 'Cannot use this sticker', {
        hint: `${paint.bold('@seedcord/testing')} can't add stickers to a test server yet.`
    });
}

export function requireSomething(data: APIMessage): void {
    const hasComponents = (data.components ?? []).length > 0;
    if (isComponentsV2(data.flags) && !hasComponents) {
        const code = String(RESTJSONErrorCodes.CannotSendAnEmptyMessage);
        throw Refusal.invalidField('components', code, 'Cannot send an empty message');
    }
    const filled =
        data.content !== '' ||
        data.embeds.length > 0 ||
        data.attachments.length > 0 ||
        hasComponents ||
        data.poll !== undefined ||
        isForward(data.message_reference);
    if (filled) return;
    throw new Refusal(
        HttpStatus.BadRequest,
        RESTJSONErrorCodes.CannotSendAnEmptyMessage,
        'Cannot send an empty message'
    );
}
