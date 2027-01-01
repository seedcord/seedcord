import { AllowedMentionsTypes, MessageFlags } from 'discord-api-types/v10';
import { sumBy } from 'es-toolkit/math/sumBy';
import { z } from 'zod';

import { countCharacters, tooLong } from '#src/discord/limits';
import { requestBody } from '#src/discord/spec/requestBody';
import { trimmedName } from '#src/discord/spec/trimmed';
import { withoutNestedNulls, withoutNulls } from '#src/discord/spec/withoutNulls';

import { layoutProblems, modalProblems } from './layoutProblems';
import { broken, outsideLimit, reports, required, schemeProblems } from './problems';
import { webhookNameProblems } from './webhookNameProblems';

import type { Broken } from './problems';
import type {
    APIAllowedMentions,
    APIEmbed,
    APIMessage,
    APIModalInteractionResponseCallbackData,
    APIUser,
    RESTAPIPoll,
    RESTPatchAPIChannelMessageJSONBody,
    RESTPostAPIChannelMessageJSONBody,
    RESTPostAPIGuildForumThreadsJSONBody,
    RESTPostAPIWebhookWithTokenJSONBody
} from 'discord-api-types/v10';

type MessageBody = Pick<
    RESTPatchAPIChannelMessageJSONBody,
    'content' | 'embeds' | 'components' | 'flags' | 'allowed_mentions'
> &
    Pick<RESTPostAPIChannelMessageJSONBody, 'poll'>;

const MAX_BOT_CONTENT = 2000;
const MAX_EMBED_CHARACTERS = 6000;
const MAX_POLL_ANSWER = 55;

// these check each field against Discord's spec. the functions below check the limits that the spec doesn't have
const contentBody = <Body>(name: Parameters<typeof requestBody>[0]): z.ZodType<Body> =>
    withoutNulls(requestBody<Body>(name));
const newMessage = contentBody<RESTPostAPIChannelMessageJSONBody>('MessageCreateRequest');
const changedMessage = withoutNestedNulls(requestBody<RESTPatchAPIChannelMessageJSONBody>('MessageEditRequestPartial'));
const forumPost = trimmedName(contentBody<RESTPostAPIGuildForumThreadsJSONBody>('CreateForumThreadRequest'));
export const interactionMessage = contentBody<RESTPostAPIChannelMessageJSONBody>(
    'IncomingWebhookInteractionRequest'
).check(reports(botMessageProblems));
export const executeWebhook = contentBody<RESTPostAPIWebhookWithTokenJSONBody>('IncomingWebhookRequestPartial').check(
    reports(botMessageProblems),
    reports(({ username }) => webhookNameProblems('username', username))
);
export const withoutLegacyFields = z.custom<APIMessage>().check(reports(legacyFieldProblems));
export const OLD_FIELDS_HINT =
    'The message still has its old text or embeds. An edit to components also has to send content: null and embeds: [].';
export const showModal = contentBody<APIModalInteractionResponseCallbackData>(
    'ModalInteractionCallbackRequestData'
).check(reports(({ components }) => modalProblems(components)));

interface MessageBodies {
    readonly create: typeof newMessage;
    readonly edit: typeof changedMessage;
    readonly forumPost: typeof forumPost;
}

const bodiesWith = (problems: (body: MessageBody) => Broken): MessageBodies => ({
    create: newMessage.check(reports(problems)),
    edit: changedMessage.check(reports(problems)),
    forumPost: forumPost.check(
        reports(function* ({ message }): Broken {
            for (const problem of problems(message)) {
                yield { ...problem, path: ['message', ...(problem.path ?? [])] };
            }
        })
    )
});

const FROM_BOT = bodiesWith(botMessageProblems);
const FROM_PERSON = bodiesWith(messageProblems);

export function messageBodies({ bot }: Pick<APIUser, 'bot'>): MessageBodies {
    return bot === true ? FROM_BOT : FROM_PERSON;
}

export function isComponentsV2(flags: number | null | undefined): boolean {
    return ((flags ?? 0) & MessageFlags.IsComponentsV2) !== 0;
}

function* botMessageProblems(body: MessageBody): Broken {
    if (countCharacters(body.content) > MAX_BOT_CONTENT) {
        // the spec has 4000, which only a user with Nitro gets
        yield outsideLimit(['content'], tooLong(MAX_BOT_CONTENT));
    }
    yield* messageProblems(body);
}

function* messageProblems(body: MessageBody): Broken {
    const { embeds, components, flags, allowed_mentions: mentions, poll } = body;
    if (embeds) yield* embedProblems(embeds);
    if (mentions) yield* mentionProblems(mentions);
    if (poll) yield* pollProblems(poll);
    if (components) yield* layoutProblems(components, isComponentsV2(flags));
    if (isComponentsV2(flags)) yield* legacyFieldProblems(body);
}

function* mentionProblems(mentions: APIAllowedMentions): Broken {
    for (const kind of [AllowedMentionsTypes.Role, AllowedMentionsTypes.User] as const) {
        if (!mentions.parse?.includes(kind) || !mentions[kind]?.length) continue;
        yield broken(
            ['allowed_mentions'],
            'MESSAGE_ALLOWED_MENTIONS_PARSE_EXCLUSIVE',
            `parse:["${kind}"] and ${kind}: [ids...] are mutually exclusive.`
        );
    }
}

function* pollProblems({ answers }: RESTAPIPoll): Broken {
    for (const [index, { poll_media: media }] of answers.entries()) {
        if (countCharacters(media.text) <= MAX_POLL_ANSWER) continue;
        yield broken(
            ['proto_data', 'poll', 'answers', String(index)],
            'POLL_ANSWER_TEXT_INVALID_LENGTH',
            `Poll answer text must be between 1 and ${String(MAX_POLL_ANSWER)} in length.`
        );
    }
}

function* legacyFieldProblems({ content, embeds }: Pick<MessageBody, 'content' | 'embeds'>): Broken {
    for (const [field, set] of [['content', content] as const, ['embeds', embeds?.length] as const]) {
        if (!set) continue;
        yield broken(
            [field],
            'MESSAGE_CANNOT_USE_LEGACY_FIELDS_WITH_COMPONENTS_V2',
            `The '${field}' field cannot be used when using MessageFlags.IS_COMPONENTS_V2`
        );
    }
}

function* embedProblems(embeds: readonly APIEmbed[]): Broken {
    const texts = embeds.flatMap(({ title, description, footer, author, fields }) => [
        title,
        description,
        footer?.text,
        author?.name,
        ...(fields ?? []).flatMap(({ name, value }) => [name, value])
    ]);
    if (sumBy(texts, countCharacters) > MAX_EMBED_CHARACTERS) {
        const message = `Embed size exceeds maximum size of ${String(MAX_EMBED_CHARACTERS)}`;
        yield broken(['embeds'], 'MAX_EMBED_SIZE_EXCEEDED', message);
    }
    for (const [index, embed] of embeds.entries()) {
        const at = ['embeds', String(index)];
        const { title, description, footer, author, fields, image, thumbnail } = embed;
        const shown = [title, description, author?.name, fields?.length, image?.url, thumbnail?.url];
        // the icon counts because Discord accepts an embed that only has a footer icon
        if (![...shown, footer?.text, footer?.icon_url].some(Boolean)) yield required([...at, 'description']);
        yield* schemeProblems(embed.url, [...at, 'url']);
        yield* schemeProblems(author?.url, [...at, 'author', 'url']);
    }
}
