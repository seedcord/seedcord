import { EmbedType, MessageReferenceType, MessageType, PollLayoutType } from 'discord-api-types/v10';
import { pick } from 'es-toolkit/object/pick';

import type { ChannelState } from './state';
import type {
    APIEmbed,
    APIMessage,
    APIMessageReference,
    APIMessageSnapshot,
    APIPoll,
    APIUser,
    RESTAPIPoll,
    RESTPostAPIChannelMessageJSONBody as MessageBody
} from 'discord-api-types/v10';

const DEFAULT_POLL_HOURS = 24;
const MS_PER_HOUR = 60 * 60 * 1000;

export function emptyMessage(id: string, channelId: string, author: APIUser): APIMessage {
    return {
        id,
        channel_id: channelId,
        author,
        content: '',
        timestamp: new Date().toISOString(),
        edited_timestamp: null,
        tts: false,
        mentions: [],
        mention_roles: [],
        mention_everyone: false,
        attachments: [],
        embeds: [],
        pinned: false,
        type: MessageType.Default,
        flags: 0,
        components: []
    };
}

// Discord leaves a thread's first message out of the thread's message count
export function startsThread({ id, channel_id: channelId, type }: APIMessage): boolean {
    return type === MessageType.ThreadStarterMessage || id === channelId;
}

export function newPoll({
    question,
    answers,
    duration,
    allow_multiselect: multiselect,
    layout_type: layout
}: RESTAPIPoll): APIPoll {
    const hours = duration ?? DEFAULT_POLL_HOURS;
    return {
        question,
        answers: answers.map(({ poll_media: media }, index) => ({ answer_id: index + 1, poll_media: media })),
        expiry: new Date(Date.now() + hours * MS_PER_HOUR).toISOString(),
        allow_multiselect: multiselect ?? false,
        layout_type: layout ?? PollLayoutType.Default,
        results: { answer_counts: [], is_finalized: false }
    };
}

export function referenceTo(
    channel: ChannelState,
    { type, message_id: messageId, channel_id: channelId }: NonNullable<MessageBody['message_reference']>
): APIMessageReference {
    return {
        type: type ?? MessageReferenceType.Default,
        message_id: messageId,
        channel_id: channelId ?? channel.id,
        ...(channel.guild_id !== undefined && { guild_id: channel.guild_id })
    };
}

// a forward has a copy of the message. later edits don't change it
export function snapshotOf(message: APIMessage): APIMessageSnapshot {
    return {
        message: structuredClone(
            pick(message, [
                'type',
                'content',
                'mentions',
                'mention_roles',
                'attachments',
                'embeds',
                'timestamp',
                'edited_timestamp',
                'flags',
                'components'
            ])
        )
    };
}

export function richEmbeds(embeds: readonly APIEmbed[] | null | undefined): APIEmbed[] {
    return (embeds ?? []).map(({ title, description, fields, footer, author, image, thumbnail, ...rest }) => ({
        ...rest,
        type: EmbedType.Rich,
        ...(title && { title: title.trim() }),
        ...(description && { description: description.trim() }),
        // Discord removes a picture without a url, a footer without text, and an author without a name
        ...(image?.url && { image }),
        ...(thumbnail?.url && { thumbnail }),
        ...(footer?.text && { footer: { ...footer, text: footer.text.trim() } }),
        ...(author?.name && { author: { ...author, name: author.name.trim() } }),
        ...(fields && {
            fields: fields.map(({ name, value, inline }) => ({
                name: name.trim(),
                value: value.trim(),
                inline: inline ?? false
            }))
        })
    }));
}
