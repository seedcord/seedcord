import { describe, expect, it } from 'vite-plus/test';

import { fromPayload, toComponentEmbed } from '#src/index';

import { thrownBy } from './helpers';

import type { EmbedElement } from '#src/index';

describe('fromPayload', () => {
    it.each([
        [
            "discord's full example",
            {
                component: {
                    type: 17,
                    spoiler: false,
                    accent_color: 1_752_220,
                    components: [
                        {
                            type: 9,
                            components: [{ type: 10, content: '# **[New version out!](https://example.com/v2)**' }],
                            accessory: { type: 2, style: 5, url: 'https://example.com/v2', label: 'Open' }
                        },
                        {
                            type: 12,
                            items: [
                                { media: { url: 'https://example.com/1.png' }, description: 'The dungeon' },
                                { media: { url: 'https://example.com/2.png' } }
                            ]
                        },
                        { type: 14, spacing: 1 },
                        {
                            type: 1,
                            components: [
                                { type: 2, style: 5, url: 'https://example.com/store', label: 'Store' },
                                { type: 2, style: 5, url: 'https://example.com/patch', label: 'Patch Notes' }
                            ]
                        },
                        { type: 14 },
                        {
                            type: 9,
                            components: [{ type: 10, content: 'Who could this be?' }],
                            accessory: { type: 11, media: { url: 'https://example.com/boss.png' }, spoiler: true }
                        }
                    ]
                }
            }
        ],
        [
            'the props that example leaves out',
            {
                component: {
                    type: 17,
                    components: [
                        { type: 14, spacing: 2, divider: false },
                        {
                            type: 1,
                            components: [
                                {
                                    type: 2,
                                    style: 5,
                                    url: 'https://example.com',
                                    emoji: { name: 'seedcord', id: '1538077321318236281', animated: true },
                                    disabled: true
                                }
                            ]
                        },
                        {
                            type: 12,
                            items: [{ media: { url: 'https://example.com/a.mp4' }, spoiler: true }]
                        },
                        {
                            type: 9,
                            components: [{ type: 10, content: 'hi' }],
                            accessory: { type: 11, media: { url: 'https://example.com/a.png' }, size: 3 }
                        }
                    ]
                }
            }
        ],
        [
            'a collapsible',
            {
                component: {
                    type: 17,
                    components: [
                        {
                            type: 24,
                            items: [
                                {
                                    label: 'Details',
                                    description: 'More about it',
                                    expanded: true,
                                    components: [{ type: 10, content: 'inside' }]
                                },
                                { label: 'More', components: [{ type: 14, spacing: 2 }] }
                            ]
                        }
                    ]
                }
            }
        ],
        [
            'an overflow menu',
            {
                component: {
                    type: 17,
                    components: [
                        {
                            type: 1,
                            components: [
                                {
                                    type: 25,
                                    groups: [
                                        {
                                            label: 'Learn',
                                            components: [
                                                {
                                                    type: 26,
                                                    style: 3,
                                                    url: 'https://example.com',
                                                    label: 'Guide',
                                                    description: 'Start here',
                                                    emoji: { name: 'seedcord', id: '1538077321318236281' },
                                                    disabled: true
                                                }
                                            ]
                                        }
                                    ]
                                }
                            ]
                        }
                    ]
                }
            }
        ]
    ])('round-trips %s', (_label, payload) => {
        expect(toComponentEmbed(fromPayload(payload))).toEqual(payload);
    });
});

// JSON.parse output or a JS caller. TypeScript does not check these
const fromJson = fromPayload as (payload: unknown) => EmbedElement;

const IMAGE = 'https://example.com/image.png';
const text = { type: 10, content: 'hi' };
const menuItem = { type: 26, style: 3, url: IMAGE, label: 'go' };
const inPayload = (...components: unknown[]): unknown => ({ component: { type: 17, components } });

describe('fromPayload keys', () => {
    // discord renders a component with an unknown key and ignores the key
    it.each([
        [
            'a mistyped key on a component',
            inPayload({ type: 9, components: [text], accessory: { type: 11, media: { url: IMAGE }, descripton: 'x' } }),
            ['component', 'components', '0', 'accessory'],
            'A thumbnail doesn\'t take "descripton". Did you mean "description"? It takes type, id, media, description, spoiler, and size.'
        ],
        [
            'a mistyped key on a gallery item',
            inPayload({ type: 12, items: [{ media: { url: IMAGE }, spolier: true }] }),
            ['component', 'components', '0', 'items', '0'],
            'A gallery item doesn\'t take "spolier". Did you mean "spoiler"? It takes media, description, and spoiler.'
        ],
        [
            'a one-letter key that is two edits from id',
            inPayload({ ...text, x: 1 }),
            ['component', 'components', '0'],
            'A text display doesn\'t take "x". It takes type, id, and content.'
        ],
        [
            // discord's crawler rendered the button and ignored the unknown key
            'a mistyped key on a button emoji',
            inPayload({
                type: 1,
                components: [{ type: 2, style: 5, url: IMAGE, label: 'go', emoji: { name: '😀', animatd: true } }]
            }),
            ['component', 'components', '0', 'components', '0'],
            'A button\'s emoji doesn\'t take "animatd". Did you mean "animated"? It takes id, name, and animated.'
        ],
        [
            'an unknown key next to component',
            { component: { type: 17, components: [text] }, extra: true },
            [],
            'A component embed payload doesn\'t take "extra". It takes component.'
        ],
        [
            'a thumbnail media key past url',
            inPayload({ type: 9, components: [text], accessory: { type: 11, media: { url: IMAGE, width: 256 } } }),
            ['component', 'components', '0', 'accessory'],
            'A thumbnail\'s media doesn\'t take "width". It takes url.'
        ],
        [
            'a gallery item media key past url',
            inPayload({ type: 12, items: [{ media: { url: IMAGE, proxy_url: IMAGE } }] }),
            ['component', 'components', '0', 'items', '0'],
            'A gallery item\'s media doesn\'t take "proxy_url". It takes url.'
        ],
        [
            'a mistyped key on a collapsible item',
            inPayload({ type: 24, items: [{ label: 'a', components: [text], expaned: true }] }),
            ['component', 'components', '0', 'items', '0'],
            'A collapsible item doesn\'t take "expaned". Did you mean "expanded"? It takes label, description, expanded, and components.'
        ],
        [
            'a mistyped key on a menu group',
            inPayload({ type: 1, components: [{ type: 25, groups: [{ labl: 'Learn', components: [] }] }] }),
            ['component', 'components', '0', 'components', '0', 'groups', '0'],
            'An overflow menu group doesn\'t take "labl". Did you mean "label"? It takes label and components.'
        ],
        [
            'a mistyped key on a menu item',
            inPayload({
                type: 1,
                components: [{ type: 25, groups: [{ components: [{ ...menuItem, descripton: 'x' }] }] }]
            }),
            ['component', 'components', '0', 'components', '0', 'groups', '0', 'components', '0'],
            'A menu item doesn\'t take "descripton". Did you mean "description"? It takes type, id, style, url, label, description, emoji, and disabled.'
        ],
        [
            'a mistyped key on a menu item emoji',
            inPayload({
                type: 1,
                components: [
                    { type: 25, groups: [{ components: [{ ...menuItem, emoji: { name: '😀', animatd: true } }] }] }
                ]
            }),
            ['component', 'components', '0', 'components', '0', 'groups', '0', 'components', '0'],
            'A menu item\'s emoji doesn\'t take "animatd". Did you mean "animated"? It takes id, name, and animated.'
        ]
    ])('rejects %s', (_label, payload, path, message) => {
        const error = thrownBy(() => fromJson(payload));

        expect(error.code).toBe('InvalidProp');
        expect(error.path).toEqual(path);
        expect(error.message.split('\nFound at')[0]).toBe(message);
    });
});

describe('fromPayload ids', () => {
    const withIds = (containerId: unknown, textId: unknown): unknown => ({
        component: { type: 17, id: containerId, components: [{ type: 10, id: textId, content: 'hi' }] }
    });

    it.each([
        [0, 2_147_483_647],
        [1, 2]
    ])("accepts ids %s and %s and doesn't copy them into the payload", (containerId, textId) => {
        expect(toComponentEmbed(fromJson(withIds(containerId, textId)))).toEqual({
            component: { type: 17, components: [{ type: 10, content: 'hi' }] }
        });
    });

    // discord's crawler didn't show a preview at all for each of these
    it.each([
        [-1, '-1'],
        [2_147_483_648, '2147483648'],
        [1.5, '1.5'],
        ['abc', '"abc"']
    ])('rejects %s as an id', (id, got) => {
        const error = thrownBy(() => fromJson(withIds(1, id)));

        expect(error.code).toBe('InvalidProp');
        expect(error.path).toEqual(['component', 'components', '0']);
        expect(error.message.split('\nFound at')[0]).toBe(
            `An id has to be a whole number from 0 to 2147483647, got ${got}.`
        );
    });

    it('rejects an id another component already uses', () => {
        const error = thrownBy(() => fromJson(withIds(7, 7)));

        expect(error.code).toBe('InvalidProp');
        expect(error.path).toEqual(['component', 'components', '0']);
        expect(error.message.split('\nFound at')[0]).toBe(
            'Another component already has the id 7. No two components in an embed can share one.'
        );
    });

    const withButtonId = (containerId: unknown, buttonId: unknown): unknown => ({
        component: {
            type: 17,
            id: containerId,
            components: [{ type: 1, components: [{ type: 2, style: 5, url: IMAGE, label: 'go', id: buttonId }] }]
        }
    });
    const BUTTON_PATH = ['component', 'components', '0', 'components', '0'];

    it("accepts an id on a button and doesn't copy it into the payload", () => {
        expect(toComponentEmbed(fromJson(withButtonId(1, 2)))).toEqual({
            component: {
                type: 17,
                components: [{ type: 1, components: [{ type: 2, style: 5, url: IMAGE, label: 'go' }] }]
            }
        });
    });

    it('rejects a button id outside the range', () => {
        const error = thrownBy(() => fromJson(withButtonId(1, -1)));

        expect(error.path).toEqual(BUTTON_PATH);
        expect(error.message.split('\nFound at')[0]).toBe(
            'An id has to be a whole number from 0 to 2147483647, got -1.'
        );
    });

    it('rejects a button id another component already uses', () => {
        const error = thrownBy(() => fromJson(withButtonId(5, 5)));

        expect(error.path).toEqual(BUTTON_PATH);
        expect(error.message.split('\nFound at')[0]).toBe(
            'Another component already has the id 5. No two components in an embed can share one.'
        );
    });
});

describe('fromPayload errors', () => {
    it.each([
        [
            'a payload that is not an object',
            'hello',
            [],
            'A component embed payload is an object like { "component": { "type": 17, ... } }, got "hello".'
        ],
        [
            'undefined in place of a payload',
            undefined,
            [],
            'A component embed payload is an object like { "component": { "type": 17, ... } }, got nothing.'
        ],
        [
            'a payload with no component',
            { components: [] },
            [],
            'A component embed payload is an object like { "component": { "type": 17, ... } }, got {"components":[]}.'
        ],
        [
            'a component that is not an object',
            inPayload(text, 'hi'),
            ['component', 'components', '1'],
            'A component has to be an object with a type, got "hi".'
        ],
        [
            'a component with no type',
            inPayload({ content: 'hi' }),
            ['component', 'components', '0'],
            'A component has to be an object with a type, got {"content":"hi"}.'
        ],
        [
            'a type a component embed does not allow',
            inPayload(text, { type: 3, custom_id: 'pick' }),
            ['component', 'components', '1'],
            "Type 3 can't go in a component embed. It takes types 1, 2, 9, 10, 11, 12, 14, 17, 24, 25, and 26."
        ],
        [
            'a button that is not a link button',
            inPayload({ type: 1, components: [{ type: 2, style: 1, custom_id: 'go', label: 'Go' }] }),
            ['component', 'components', '0', 'components', '0'],
            'A component embed only takes link buttons, which have style 5 and a url. This one has style 1.'
        ],
        [
            'a menu item with a custom id',
            inPayload({
                type: 1,
                components: [
                    { type: 25, groups: [{ components: [{ type: 26, style: 1, custom_id: 'pick', label: 'Pick' }] }] }
                ]
            }),
            ['component', 'components', '0', 'components', '0', 'groups', '0', 'components', '0'],
            'A component embed only takes link menu items, which have style 3 and a url. This one has style 1.'
        ],
        [
            'a menu item without a style',
            inPayload({
                type: 1,
                components: [{ type: 25, groups: [{ components: [{ type: 26, url: IMAGE, label: 'Guide' }] }] }]
            }),
            ['component', 'components', '0', 'components', '0', 'groups', '0', 'components', '0'],
            "A component embed only takes link menu items, which have style 3 and a url. This one doesn't have a style."
        ],
        [
            'a gallery item that is not an object',
            inPayload({ type: 12, items: [null] }),
            ['component', 'components', '0', 'items', '0'],
            'A gallery item has to be an object like { "media": { "url": "https://..." } }, got null.'
        ],
        [
            'a collapsible item that is not an object',
            inPayload({ type: 24, items: [null] }),
            ['component', 'components', '0', 'items', '0'],
            'A collapsible item has to be an object like { "label": "Details", "components": [...] }, got null.'
        ],
        [
            'a menu group that is not an object',
            inPayload({ type: 1, components: [{ type: 25, groups: ['Learn'] }] }),
            ['component', 'components', '0', 'components', '0', 'groups', '0'],
            'An overflow menu group has to be an object like { "components": [...] }, got "Learn".'
        ]
    ])('rejects %s and says where it is', (_label, payload, path, message) => {
        const error = thrownBy(() => fromJson(payload));

        expect(error.code).toBe('InvalidStructure');
        expect(error.path).toEqual(path);
        expect(error.message.split('\nFound at')[0]).toBe(message);
    });

    it('reports the tree checks at the JSON path of the component that broke', () => {
        const error = thrownBy(() =>
            toComponentEmbed(
                fromJson(inPayload(text, { type: 9, components: [{ type: 10, content: '' }], accessory: text }))
            )
        );

        expect(error.path).toEqual(['component', 'components', '1', 'components', '0']);
    });

    it.each([
        [
            'a separator spacing',
            { type: 14, spacing: 3 },
            ['component', 'components', '1'],
            'A separator spacing has to be 1 (small) or 2 (large), got 3.'
        ],
        [
            'a thumbnail size',
            { type: 9, components: [text], accessory: { type: 11, media: { url: IMAGE }, size: 5 } },
            ['component', 'components', '1', 'accessory'],
            'A thumbnail size has to be 0 (largeResponsive), 1 (large), 2 (mediumResponsive), 3 (medium), or 4 (small), got 5.'
        ]
    ])('rejects %s in the numbers the JSON uses', (_label, component, path, message) => {
        const error = thrownBy(() => fromJson(inPayload(text, component)));

        expect(error.code).toBe('InvalidProp');
        expect(error.path).toEqual(path);
        expect(error.message.split('\nFound at')[0]).toBe(message);
    });

    // JSX accepts these shapes. discord's JSON does not
    it.each([
        [
            'a number as content',
            inPayload({ type: 10, content: 5 }),
            ['component', 'components', '0'],
            "A text display's content has to be a string, got 5."
        ],
        [
            'an array as content',
            inPayload({ type: 10, content: ['a', 'b'] }),
            ['component', 'components', '0'],
            'A text display\'s content has to be a string, got ["a","b"].'
        ],
        [
            'a text display with no content',
            inPayload({ type: 10 }),
            ['component', 'components', '0'],
            "A text display's content has to be a string, got nothing."
        ],
        [
            'a string as a button emoji',
            inPayload({ type: 1, components: [{ type: 2, style: 5, url: IMAGE, label: 'go', emoji: '😀' }] }),
            ['component', 'components', '0', 'components', '0'],
            'A button\'s emoji has to be an object like { "name": "😀" }, got "😀".'
        ],
        [
            'a string as a thumbnail media',
            inPayload({ type: 9, components: [text], accessory: { type: 11, media: IMAGE } }),
            ['component', 'components', '0', 'accessory'],
            `A thumbnail's media has to be an object like { "url": "https://..." }, got "${IMAGE}".`
        ],
        [
            'a string as a container list',
            { component: { type: 17, components: 'abc' } },
            ['component'],
            'A container\'s "components" has to be an array, got "abc".'
        ],
        [
            'an object as a gallery list',
            inPayload({ type: 12, items: {} }),
            ['component', 'components', '0'],
            'A media gallery\'s "items" has to be an array, got {}.'
        ],
        [
            'a gallery item with no media',
            inPayload({ type: 12, items: [{ description: 'alt' }] }),
            ['component', 'components', '0', 'items', '0'],
            'A gallery item\'s media has to be an object like { "url": "https://..." }, got nothing.'
        ]
    ])('rejects %s', (_label, payload, path, message) => {
        const error = thrownBy(() => fromJson(payload));

        expect(error.code).toBe('InvalidProp');
        expect(error.path).toEqual(path);
        expect(error.message.split('\nFound at')[0]).toBe(message);
    });

    // discord-api-types allows null here
    it("accepts a null accent_color and doesn't copy it", () => {
        expect(toComponentEmbed(fromJson({ component: { type: 17, accent_color: null, components: [text] } }))).toEqual(
            {
                component: { type: 17, components: [text] }
            }
        );
    });

    it('reports a type a component embed does not allow before a bad id on it', () => {
        const error = thrownBy(() => fromJson(inPayload({ type: 3, id: -1 })));

        expect(error.message).toMatch(/^Type 3 can't go in a component embed\./);
    });

    it('words the error for a button without a url', () => {
        const button = { type: 2, style: 5, label: 'go' };

        const error = thrownBy(() => toComponentEmbed(fromJson(inPayload({ type: 1, components: [button] }))));

        expect(error.message.split('\nFound at')[0]).toBe(
            'The <LinkButton> url must be an http or https URL, got nothing.'
        );
    });

    it('lets the tree report a section without an accessory', () => {
        const error = thrownBy(() => toComponentEmbed(fromJson(inPayload({ type: 9, components: [text] }))));

        expect(error.path).toEqual(['component', 'components', '0']);
        expect(error.message).toBe(
            'A <Section> needs exactly one accessory (a <Thumbnail>, <LinkButton>, or <OverflowMenu>), got none.\nFound at component > components > 0'
        );
    });
});
