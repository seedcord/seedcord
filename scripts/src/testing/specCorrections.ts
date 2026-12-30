import { schemaPath } from './correctSpec';

import type { Correction } from './correctSpec';

const ANYTHING = {};

export const SPEC_CORRECTIONS: readonly Correction[] = [
    // these accept extra fields because a bot can send back an embed that Discord returned
    ...[
        'RichEmbedAudio',
        'RichEmbedAuthor',
        'RichEmbedFooter',
        'RichEmbedImage',
        'RichEmbedProvider',
        'RichEmbedThumbnail',
        'RichEmbedVideo',
        'UnfurledMediaRequest'
    ].map((name) => ({ at: schemaPath(name, 'additionalProperties'), now: true })),
    { at: schemaPath('RichEmbed', 'properties', 'components'), now: ANYTHING },
    { at: schemaPath('RichEmbed', 'properties', 'flags'), now: ANYTHING },
    { at: schemaPath('FileComponentForMessageRequest', 'properties', 'name'), now: ANYTHING },
    { at: schemaPath('FileComponentForMessageRequest', 'properties', 'size'), now: ANYTHING },

    // Discord's docs list these fields
    ...[
        'ApplicationCommandCreateRequest',
        'ApplicationCommandPatchRequestPartial',
        'ApplicationCommandUpdateRequest'
    ].flatMap((name) => [
        { at: schemaPath(name, 'properties', 'default_permission'), now: { type: 'boolean' } },
        { at: schemaPath(name, 'properties', 'nsfw'), now: { type: 'boolean' } }
    ]),
    { at: schemaPath('ComponentEmojiForRequest', 'properties', 'animated'), now: { type: 'boolean' } },
    { at: schemaPath('GuildPatchRequestPartial', 'properties', 'owner_id'), now: { type: 'string' } },

    // a custom emoji only needs its id
    { at: schemaPath('ComponentEmojiForRequest', 'required'), was: ['name'], now: [] },

    // Discord also accepts 1 for a forwarded message
    { at: schemaPath('MessageReferenceType', 'oneOf', '1'), now: { const: 1 } },

    // a string because Discord's docs tell bots to send one
    {
        at: schemaPath('ApplicationUpdateFormPartial', 'properties', 'description'),
        was: { type: ['object', 'null'] },
        now: { type: 'string', maxLength: 400 }
    },

    // discord.js numbers its uploads from 0
    {
        at: schemaPath('MessageAttachmentRequest', 'properties', 'id'),
        was: { $ref: '#/components/schemas/SnowflakeType' },
        now: { anyOf: [{ type: 'string', pattern: String.raw`^\d+$` }, { type: 'integer' }] }
    },

    // routes from Discord's docs
    { at: ['paths', '/applications/{application_id}/skus'], now: { get: {} } },
    { at: ['paths', '/guilds/{guild_id}/members/@me/nick'], now: { patch: {} } },
    { at: ['paths', '/oauth2/token'], now: { post: {} } },
    { at: ['paths', '/oauth2/token/revoke'], now: { post: {} } }
];
