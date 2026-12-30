import { MessageFlags } from 'discord-api-types/v10';

export type Call = readonly [method: string, path: string, body?: object];

export interface Ids {
    readonly application: string;
    readonly guild: string;
    readonly channel: string;
}

const V2 = MessageFlags.IsComponentsV2;
const NOBODY = '100000000000000001';
const long = (length: number): string => 'a'.repeat(length);
const many = <Item>(length: number, make: (index: number) => Item): Item[] =>
    Array.from({ length }, (_, index) => make(index));

const text = (content: string): object => ({ type: 10, content });
const button = (extra: object = {}): object => ({ type: 2, style: 1, custom_id: 'a', label: 'a', ...extra });
const row = (...components: object[]): object => ({ type: 1, components });
const menuItem = (extra: object = {}): object => ({ type: 26, custom_id: 'a', label: 'a', ...extra });
const overflow = (...components: object[]): object => ({ type: 25, groups: [{ components }] });
const options = (length: number, extra: object = {}): object[] =>
    many(length, (index) => ({ label: 'a', value: String(index), ...extra }));
const select = (extra: object = {}): object => ({ type: 3, custom_id: 'a', options: options(2), ...extra });
const withRow = (...components: object[]): object => ({ content: 'a', components: [row(...components)] });

const messages: Record<string, object> = {
    'content over 2000 characters': { content: long(2001) },
    'an object as the content': { content: { text: 'a' } },
    'text as the embeds': { embeds: 'a' },
    'an object as the title of an embed': { embeds: [{ title: { text: 'a' } }] },
    'an unknown component type': withRow({ type: 99 }),
    'a button without a custom id': withRow({ type: 2, style: 1, label: 'a' }),
    'a button with a long label': withRow(button({ label: long(81) })),
    'a button with a long custom id': withRow(button({ custom_id: long(101) })),
    'a button without a label or an emoji': withRow({ type: 2, style: 1, custom_id: 'a' }),
    'a link button without a url': withRow({ type: 2, style: 5, label: 'a' }),
    'a link button with a custom id': withRow(button({ style: 5, url: 'https://seedcord.org' })),
    'a primary button with a url': withRow(button({ url: 'https://seedcord.org' })),
    'a button with an unknown style': withRow(button({ style: 9 })),
    'two buttons with one custom id': withRow(button(), button()),
    'six buttons in a row': withRow(...many(6, (index) => button({ custom_id: String(index) }))),
    'a select menu beside a button': withRow(button(), select({ custom_id: 'b' })),
    'a select menu with 26 options': withRow(select({ options: options(26) })),
    'a select menu without options': withRow(select({ options: [] })),
    'a select menu with a repeated value': withRow(select({ options: options(2, { value: 'same' }) })),
    'a select menu with too many max values': withRow(select({ max_values: 3 })),
    'a select menu with min over max': withRow(select({ min_values: 2, max_values: 1 })),
    'a select menu with a long placeholder': withRow(select({ placeholder: long(151) })),
    'an empty row': { content: 'a', components: [row()] },
    'six rows': { content: 'a', components: many(6, (index) => row(button({ custom_id: String(index) }))) },
    'a button outside a row': { content: 'a', components: [button()] },
    'a text input in a message': withRow({ type: 4, custom_id: 'a', style: 1, label: 'a' }),
    'a text display without the v2 flag': { content: 'a', components: [text('a')] },
    'an embed with a long title': { embeds: [{ title: long(257) }] },
    'an embed with a long description': { embeds: [{ description: long(4097) }] },
    'an embed with 26 fields': { embeds: [{ fields: many(26, () => ({ name: 'a', value: 'a' })) }] },
    'an embed field without a value': { embeds: [{ fields: [{ name: 'a' }] }] },
    'an embed field with a blank value': { embeds: [{ fields: [{ name: 'a', value: ' ' }] }] },
    'an embed with a long footer': { embeds: [{ footer: { text: long(2049) } }] },
    'an embed with a bad url': { embeds: [{ title: 'a', url: 'nope' }] },
    'an embed with a bad color': { embeds: [{ title: 'a', color: 0x1_00_00_00 }] },
    'eleven embeds': { embeds: many(11, () => ({ title: 'a' })) },
    'embeds over 6000 characters': { embeds: many(2, () => ({ description: long(3500) })) },
    'parse with explicit users': { content: 'a', allowed_mentions: { parse: ['users'], users: [NOBODY] } },
    'an unknown value in parse': { content: 'a', allowed_mentions: { parse: ['nope'] } },
    'v2 with content': { flags: V2, content: 'a', components: [text('a')] },
    'v2 with embeds': { flags: V2, embeds: [{ title: 'a' }], components: [text('a')] },
    'v2 with an empty text display': { flags: V2, components: [text('')] },
    'v2 with too much text': { flags: V2, components: many(2, () => text(long(2500))) },
    'v2 with 41 components': {
        flags: V2,
        components: many(5, () => ({ type: 17, components: many(8, () => text('a')) }))
    },
    'a section without an accessory': { flags: V2, components: [{ type: 9, components: [text('a')] }] },
    'a section with four texts': {
        flags: V2,
        components: [{ type: 9, components: many(4, () => text('a')), accessory: button() }]
    },
    'a container in a container': {
        flags: V2,
        components: [{ type: 17, components: [{ type: 17, components: [text('a')] }] }]
    },
    'a gallery with 11 items': {
        flags: V2,
        components: [{ type: 12, items: many(11, () => ({ media: { url: 'https://seedcord.org/a.png' } })) }]
    },
    'a gallery without items': { flags: V2, components: [{ type: 12, items: [] }] },
    'a poll with one long answer': {
        poll: { question: { text: 'a' }, answers: [{ poll_media: { text: long(56) } }] }
    },
    'a poll with a long question': {
        poll: { question: { text: long(301) }, answers: [{ poll_media: { text: 'a' } }] }
    },
    'a premium button without a sku': withRow({ type: 2, style: 6 }),
    'a primary button with a sku and an emoji': withRow({ type: 2, style: 1, sku_id: NOBODY, emoji: { name: '😀' } }),
    'a primary button with a sku': withRow(button({ sku_id: NOBODY })),
    'a button with an empty label': withRow(button({ label: '' })),
    'a button with text for an emoji': withRow(button({ emoji: { name: 'nope' } })),
    'a select menu option without a label': withRow(select({ options: [{ value: 'a' }] })),
    'a select menu with too many defaults': withRow(select({ options: options(2, { default: true }) })),
    'an embed with only a color': { embeds: [{ color: 1 }] },
    'an embed with a bad image url': { embeds: [{ title: 'a', image: { url: 'nope' } }] },
    'an embed with an ftp url': { embeds: [{ title: 'a', url: 'ftp://seedcord.org' }] },
    'an embed with a missing attachment': { embeds: [{ title: 'a', image: { url: 'attachment://a.png' } }] },
    'an embed with a bad timestamp': { embeds: [{ title: 'a', timestamp: 'nope' }] },
    'an embed with an empty field value': { embeds: [{ fields: [{ name: 'a', value: '' }] }] },
    'two broken rules': { content: long(2001), embeds: [{ title: long(257) }] },
    'two broken rules in components': withRow(button({ label: long(81) }), button()),
    'a v2 message without components': { flags: V2 },
    'a v2 message with six rows': {
        flags: V2,
        components: many(6, (index) => row(button({ custom_id: String(index) })))
    },
    'a file component with a normal url': {
        flags: V2,
        components: [{ type: 13, file: { url: 'https://seedcord.org/a.txt' } }]
    },
    'a user select menu with too many defaults': withRow({
        type: 5,
        custom_id: 'a',
        default_values: [
            { id: NOBODY, type: 'user' },
            { id: '100000000000000002', type: 'user' }
        ]
    }),
    'a link button with an ftp url': withRow({ type: 2, style: 5, label: 'a', url: 'ftp://seedcord.org' }),
    // eslint-disable-next-line no-script-url -- Discord has to refuse this one
    'a link button with a javascript url': withRow({ type: 2, style: 5, label: 'a', url: 'javascript:alert(1)' }),
    'a link button with a discord url': withRow({ type: 2, style: 5, label: 'a', url: 'discord://-/channels/@me' }),
    "an ftp url for an embed's author": { embeds: [{ author: { name: 'a', url: 'ftp://seedcord.org' } }] },
    "an ftp url for an embed's image": { embeds: [{ title: 'a', image: { url: 'ftp://seedcord.org/a.png' } }] },
    "an ftp url for an embed's icon": {
        embeds: [{ footer: { text: 'a', icon_url: 'ftp://seedcord.org/a.png' } }]
    },
    'an ftp url in a gallery': {
        flags: V2,
        components: [{ type: 12, items: [{ media: { url: 'ftp://seedcord.org/a.png' } }] }]
    },
    '1001 emojis as the content': { content: '😀'.repeat(1001) },
    '2001 emojis as the content': { content: '😀'.repeat(2001) },
    'a button with 41 emojis as its label': withRow(button({ label: '😀'.repeat(41) })),
    'an embed with 129 emojis as its title': { embeds: [{ title: '😀'.repeat(129) }] },
    'a poll with 28 emojis as an answer': {
        poll: { question: { text: 'a' }, answers: [{ poll_media: { text: '😀'.repeat(28) } }] }
    },
    'v2 with 2001 emojis': { flags: V2, components: [text('😀'.repeat(2001))] },
    'an unknown sticker': { content: 'a', sticker_ids: [NOBODY] },
    'an overflow menu without the v2 flag': withRow(overflow(menuItem())),
    'an overflow menu beside a select menu': {
        flags: V2,
        components: [row(overflow(menuItem()), select({ custom_id: 'b' }))]
    },
    'an overflow menu outside a row': { flags: V2, components: [overflow(menuItem())] },
    'an overflow menu with nine items in two groups': {
        flags: V2,
        components: [
            row({
                type: 25,
                groups: many(2, (group) => ({
                    components: many(group === 0 ? 5 : 4, (index) =>
                        menuItem({ custom_id: `${String(group)}-${String(index)}` })
                    )
                }))
            })
        ]
    },
    'two menu items with one custom id': { flags: V2, components: [row(overflow(menuItem(), menuItem()))] },
    'a menu item without a custom id': { flags: V2, components: [row(overflow({ type: 26, label: 'a' }))] },
    'a link item without a url': { flags: V2, components: [row(overflow({ type: 26, style: 3, label: 'a' }))] },
    'a link item with a custom id': {
        flags: V2,
        components: [row(overflow(menuItem({ style: 3, url: 'https://seedcord.org' })))]
    },
    'a link item with an ftp url': {
        flags: V2,
        components: [row(overflow({ type: 26, style: 3, label: 'a', url: 'ftp://seedcord.org' }))]
    },
    'a menu item with text for an emoji': {
        flags: V2,
        components: [row(overflow(menuItem({ emoji: { name: 'nope' } })))]
    },
    'a collapsible in a collapsible': {
        flags: V2,
        components: [{ type: 24, items: [{ label: 'a', components: [{ type: 24, items: [] }] }] }]
    }
};

const option = (extra: object = {}): object => ({ type: 3, name: 'a', description: 'a', ...extra });

// default_member_permissions hides a command from everyone but admins, in case Discord takes one of these
const commands: Record<string, object> = {
    'an uppercase name': { name: 'Ban' },
    'a name with a space': { name: 'ban user' },
    'a long name': { name: long(33) },
    'a command without a description': { description: undefined },
    'a long description': { description: long(101) },
    'an option without a description': { options: [option({ description: undefined })] },
    'an option with an uppercase name': { options: [option({ name: 'Target' })] },
    'two options with one name': { options: [option(), option()] },
    'a required option after an optional one': { options: [option(), option({ name: 'b', required: true })] },
    '26 options': { options: many(26, (index) => option({ name: `a${String(index)}` })) },
    '26 choices': {
        options: [option({ choices: many(26, (index) => ({ name: String(index), value: String(index) })) })]
    },
    'a choice with the wrong type': { options: [option({ type: 4, choices: [{ name: 'a', value: 'a' }] })] },
    'choices with autocomplete': { options: [option({ autocomplete: true, choices: [{ name: 'a', value: 'a' }] })] },
    'a subcommand beside an option': { options: [option({ type: 1 }), option({ name: 'b' })] },
    'an option name with a space': { options: [option({ name: 'a b' })] },
    'a subcommand after an option': { options: [option(), option({ type: 1, name: 'b' })] },
    'a subcommand with a broken option': {
        options: [option({ type: 1, options: [option(), option({ name: 'b', required: true })] })]
    },
    'an option with min over max': { options: [option({ type: 4, min_value: 5, max_value: 1 })] },
    'two choices with one name': {
        options: [
            option({
                choices: [
                    { name: 'a', value: 'a' },
                    { name: 'a', value: 'b' }
                ]
            })
        ]
    },
    'a command over 8000 characters': {
        options: many(25, (index) =>
            option({
                name: `a${String(index)}`,
                description: long(100),
                choices: many(3, (choice) => ({ name: `${String(choice)}${long(99)}`, value: String(choice) }))
            })
        )
    },
    'a command with 4500 emojis': {
        options: [
            option({
                choices: many(25, (index) => {
                    const text = `${'😀'.repeat(90)}${String(index)}`;
                    return { name: text, value: text };
                })
            })
        ]
    },
    'a translated name with an uppercase letter': { name_localizations: { de: 'Bannen' } },
    'a translated name with a space': { name_localizations: { de: 'ban nen' } },
    'a long translated name': { name_localizations: { de: long(33) } },
    'a long translated description': { description_localizations: { de: long(101) } },
    'an unknown language': { name_localizations: { xx: 'a' } },
    'an unknown language for a description': { description_localizations: { xx: 'a' } },
    "an option's translated name with an uppercase letter": { options: [option({ name_localizations: { de: 'A' } })] },
    "an option's translated name with a space": { options: [option({ name_localizations: { de: 'a b' } })] },
    'an unknown language for an option': { options: [option({ name_localizations: { xx: 'a' } })] },
    "an unknown language for a user command's name": {
        type: 2,
        name: 'Report user',
        description: undefined,
        name_localizations: { xx: 'a' }
    },
    'a user command with a description': { type: 2, name: 'Report user', description: 'a' },
    'a user command with options': { type: 2, name: 'Report user', description: undefined, options: [option()] }
};

const commandBase = { name: 'testing-parity', description: 'a', default_member_permissions: '0' };

export const unknowns: Record<string, (ids: Ids) => Call> = {
    'an unknown channel': () => ['GET', `/channels/${NOBODY}`],
    'an unknown server': () => ['GET', `/guilds/${NOBODY}`],
    'an unknown member': ({ guild }) => ['GET', `/guilds/${guild}/members/${NOBODY}`],
    'an unknown user': () => ['GET', `/users/${NOBODY}`],
    'an unknown role': ({ guild }) => ['GET', `/guilds/${guild}/roles/${NOBODY}`],
    'an unknown message': ({ channel }) => ['GET', `/channels/${channel}/messages/${NOBODY}`],
    'an unknown message to delete': ({ channel }) => ['DELETE', `/channels/${channel}/messages/${NOBODY}`],
    'an unknown command': (ids) => ['GET', `${commandPath(ids)}/${NOBODY}`],
    'an unknown webhook': () => ['GET', `/webhooks/${NOBODY}`],
    'an unknown interaction': () => ['POST', `/interactions/${NOBODY}/a/callback`, { type: 5 }],
    'an unknown interaction reply': ({ application }) => [
        'PATCH',
        `/webhooks/${application}/a/messages/@original`,
        { content: 'a' }
    ],
    'a kick of an unknown member': ({ guild }) => ['DELETE', `/guilds/${guild}/members/${NOBODY}`],
    'a ban of an unknown user': ({ guild }) => ['PUT', `/guilds/${guild}/bans/${NOBODY}`, {}],
    'an unban of someone without a ban': ({ guild }) => ['DELETE', `/guilds/${guild}/bans/${NOBODY}`],
    'a bulk ban of an unknown user': ({ guild }) => ['POST', `/guilds/${guild}/bulk-ban`, { user_ids: [NOBODY] }],
    'a mute of a member outside voice': ({ guild, application }) => [
        'PATCH',
        `/guilds/${guild}/members/${application}`,
        { mute: true }
    ],
    'a voice move of a member outside voice': ({ guild, channel, application }) => [
        'PATCH',
        `/guilds/${guild}/members/${application}`,
        { channel_id: channel }
    ],
    'a role for an unknown member': ({ guild }) => ['PUT', `/guilds/${guild}/members/${NOBODY}/roles/${NOBODY}`],
    "@everyone as a member's role": ({ guild, application }) => [
        'PUT',
        `/guilds/${guild}/members/${application}/roles/${guild}`
    ],
    'a role with a gradient': ({ guild }) => [
        'POST',
        `/guilds/${guild}/roles`,
        { name: 'testing-parity', permissions: '0', colors: { primary_color: 1, secondary_color: 2 } }
    ],
    'a direct message to an unknown user': () => ['POST', '/users/@me/channels', { recipient_id: NOBODY }],
    'a direct message to itself': ({ application }) => ['POST', '/users/@me/channels', { recipient_id: application }],
    'a bulk delete of one message': ({ channel }) => [
        'POST',
        `/channels/${channel}/messages/bulk-delete`,
        { messages: [NOBODY] }
    ]
};

export const forbidden: Record<string, (ids: Ids) => Call> = {
    'a new channel': ({ guild }) => ['POST', `/guilds/${guild}/channels`, { name: 'a' }],
    'a new role': ({ guild }) => ['POST', `/guilds/${guild}/roles`, { name: 'a' }],
    'the bans': ({ guild }) => ['GET', `/guilds/${guild}/bans`],
    'a ban of an unknown user': ({ guild }) => ['PUT', `/guilds/${guild}/bans/${NOBODY}`, {}],
    'a kick of an unknown member': ({ guild }) => ['DELETE', `/guilds/${guild}/members/${NOBODY}`],
    webhooks: ({ channel }) => ['GET', `/channels/${channel}/webhooks`],
    'a bulk delete of one message': ({ channel }) => [
        'POST',
        `/channels/${channel}/messages/bulk-delete`,
        { messages: [NOBODY] }
    ],
    'a bulk delete': ({ channel }) => [
        'POST',
        `/channels/${channel}/messages/bulk-delete`,
        { messages: [NOBODY, '100000000000000002'] }
    ]
};

export function commandPath({ application, guild }: Pick<Ids, 'application' | 'guild'>): string {
    return `/applications/${application}/guilds/${guild}/commands`;
}

export const badMessages = Object.entries(messages).map(([name, body]): [string, (ids: Ids) => Call] => [
    name,
    ({ channel }) => ['POST', `/channels/${channel}/messages`, body]
]);

export const badCommands = Object.entries(commands).map(([name, body]): [string, (ids: Ids) => Call] => [
    name,
    (ids) => ['POST', commandPath(ids), { ...commandBase, ...body }]
]);
