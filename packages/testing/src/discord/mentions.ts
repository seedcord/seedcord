import { AllowedMentionsTypes, FormattingPatterns } from 'discord-api-types/v10';

import { componentText } from './components';

import type { ChannelState, MessageState } from './state';
import type { World } from './World';
import type { APIAllowedMentions, APIMessage, APIUser } from 'discord-api-types/v10';

interface MentionSource {
    readonly channel: ChannelState;
    readonly author: APIUser;
    readonly message: Pick<APIMessage, 'content' | 'components'>;
    readonly repliesTo: MessageState | undefined;
    readonly webhookId: string | undefined;
    readonly allowed: APIAllowedMentions | null | undefined;
}

type Mentions = Pick<APIMessage, 'mentions' | 'mention_roles' | 'mention_everyone'>;

const { Everyone, Role: Roles, User: Users } = AllowedMentionsTypes;
const EVERY_KIND: APIAllowedMentions = { parse: [Everyone, Roles, Users], replied_user: true };
// https://docs.discord.com/developers/resources/message#allowed-mentions-object
const REPLY_DEFAULT: APIAllowedMentions = { parse: [Users] };
// inline code and code blocks. a mention inside them doesn't ping
const CODE = /(?<!`)(`+)(?!`)[^]*?[^`]\1(?!`)/g;
// Discord doesn't ping everyone after a backslash. it still pings a user there
const EVERYONE = /(?<!\\)@(everyone|here)\b/;

export function mentionsIn(world: World, { channel, author, message, repliesTo, ...source }: MentionSource): Mentions {
    const text = withoutCode(message);
    const guild = world.guildOf(channel);
    const { User, Role } = FormattingPatterns;
    const isInteractionReply = source.webhookId === world.applicationId;
    const allowed = source.allowed ?? (isInteractionReply ? REPLY_DEFAULT : EVERY_KIND);
    const allows = (kind: AllowedMentionsTypes, ids: readonly string[] = [], id = ''): boolean =>
        allowed.parse?.includes(kind) === true || ids.includes(id);

    const users = idsIn(text, User).filter((id) => allows(Users, allowed.users, id));
    if (repliesTo && allowed.replied_user === true) users.push(repliesTo.data.author.id);
    // a webhook pings with the permissions of the bot that made it
    const senderId = world.webhooks.get(source.webhookId ?? '')?.user?.id ?? author.id;
    const canMentionEveryone = !guild || world.missingIn(channel, senderId, ['MentionEveryone']).length === 0;
    return {
        mentions: [...new Set(users)].flatMap((id) => world.users.get(id) ?? []),
        mention_roles: idsIn(text, Role)
            .filter((id) => {
                const role = guild?.roles.get(id);
                return role && (role.mentionable || canMentionEveryone);
            })
            .filter((id) => allows(Roles, allowed.roles, id)),
        mention_everyone: EVERYONE.test(text) && canMentionEveryone && allows(Everyone)
    };
}

// a components v2 message has its text in text displays
function withoutCode({ content, components }: MentionSource['message']): string {
    return [content, ...componentText(components ?? [])].map((text) => text.replaceAll(CODE, ' ')).join('\n');
}

function idsIn(text: string, pattern: RegExp): string[] {
    const matches = text.matchAll(new RegExp(pattern, 'g'));
    return [...new Set(matches.map(({ groups }) => groups?.id ?? ''))];
}
