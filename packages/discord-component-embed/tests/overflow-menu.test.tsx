/** @jsxImportSource react */
import { describe, expect, it } from 'vite-plus/test';

import {
    ActionRow,
    Collapsible,
    CollapsibleItem,
    Container,
    LinkButton,
    LinkMenuItem,
    OverflowMenu,
    OverflowMenuGroup,
    Section,
    TextDisplay,
    fromPayload,
    toComponentEmbed
} from '#src/index';

import { expectEmbedError, thrownBy } from './helpers';

import type { EmbedElement } from '#src/index';
import type { ReactElement } from 'react';

const URL = 'https://example.com';

function inRow(menu: ReactElement): ReactElement {
    return (
        <Container>
            <ActionRow>{menu}</ActionRow>
        </Container>
    );
}

function items(count: number): ReactElement[] {
    return Array.from({ length: count }, (_, index) => (
        <LinkMenuItem key={index} url={URL} label={`Item ${String(index)}`} />
    ));
}

describe('OverflowMenu', () => {
    it('puts items written straight inside the menu in one group, next to a button in a row', () => {
        const embed = toComponentEmbed(
            inRow(
                <>
                    <LinkButton url={URL} label="Open" />
                    <OverflowMenu>
                        <LinkMenuItem
                            url={`${URL}/guide`}
                            label="Guide"
                            description="Start here"
                            emoji={{ name: '📖' }}
                            disabled
                        />
                        <LinkMenuItem url={`${URL}/docs`} label="Docs" />
                    </OverflowMenu>
                </>
            )
        );

        expect(embed.component.components[0]).toEqual({
            type: 1,
            components: [
                { type: 2, style: 5, url: URL, label: 'Open' },
                {
                    type: 25,
                    groups: [
                        {
                            components: [
                                {
                                    type: 26,
                                    style: 3,
                                    url: `${URL}/guide`,
                                    label: 'Guide',
                                    description: 'Start here',
                                    emoji: { name: '📖' },
                                    disabled: true
                                },
                                { type: 26, style: 3, url: `${URL}/docs`, label: 'Docs' }
                            ]
                        }
                    ]
                }
            ]
        });
    });

    it("writes labeled groups when the menu is a section's accessory inside a collapsible", () => {
        const embed = toComponentEmbed(
            <Container>
                <Collapsible>
                    <CollapsibleItem label="Links">
                        <Section
                            accessory={
                                <OverflowMenu>
                                    <OverflowMenuGroup label="Learn">
                                        <LinkMenuItem url={URL} label="Guide" />
                                    </OverflowMenuGroup>
                                    <OverflowMenuGroup>
                                        <LinkMenuItem url={URL} label="GitHub" />
                                    </OverflowMenuGroup>
                                </OverflowMenu>
                            }
                        >
                            <TextDisplay>hi</TextDisplay>
                        </Section>
                    </CollapsibleItem>
                </Collapsible>
            </Container>
        );

        expect(embed.component.components[0]).toEqual({
            type: 24,
            items: [
                {
                    label: 'Links',
                    components: [
                        {
                            type: 9,
                            components: [{ type: 10, content: 'hi' }],
                            accessory: {
                                type: 25,
                                groups: [
                                    { label: 'Learn', components: [{ type: 26, style: 3, url: URL, label: 'Guide' }] },
                                    { components: [{ type: 26, style: 3, url: URL, label: 'GitHub' }] }
                                ]
                            }
                        }
                    ]
                }
            ]
        });
    });

    // @ts-expect-error a JS caller can still leave the label out
    const unlabeled = <LinkMenuItem key="a" url={URL} />;

    it.each([
        ['no label', unlabeled, '<LinkMenuItem> needs a label.'],
        ['an empty label', <LinkMenuItem key="a" url={URL} label="" />, '<LinkMenuItem> needs a label.'],
        [
            'a label over 80 characters',
            <LinkMenuItem key="a" url={URL} label={'L'.repeat(81)} />,
            "The <LinkMenuItem> label is 81 characters, 1 over Discord's limit of 80."
        ],
        [
            'an empty description',
            <LinkMenuItem key="a" url={URL} label="Guide" description="" />,
            'The <LinkMenuItem> description is empty. Give it some text or leave it out.'
        ],
        [
            'a description over 100 characters',
            <LinkMenuItem key="a" url={URL} label="Guide" description={'d'.repeat(101)} />,
            "The <LinkMenuItem> description is 101 characters, 1 over Discord's limit of 100."
        ],
        [
            'a url over 512 characters',
            <LinkMenuItem key="a" url={`${URL}/${'a'.repeat(493)}`} label="Guide" />,
            "The <LinkMenuItem> url is 513 characters, 1 over Discord's limit of 512."
        ],
        [
            'a discord url',
            <LinkMenuItem key="a" url="discord://-/channels/@me" label="Open Discord" />,
            'The <LinkMenuItem> url must be an http or https URL, got "discord://-/channels/@me".'
        ],
        [
            'an ftp url',
            <LinkMenuItem key="a" url="ftp://example.com" label="Files" />,
            'The <LinkMenuItem> url must be an http or https URL, got "ftp://example.com".'
        ]
    ])('rejects a menu item with %s', (_label, item, message) => {
        expectEmbedError(() => toComponentEmbed(inRow(<OverflowMenu>{item}</OverflowMenu>)), message);
    });

    it.each([
        [
            'no items',
            <OverflowMenu key="a">{[]}</OverflowMenu>,
            '<OverflowMenu> needs 1 to 8 <LinkMenuItem> or <OverflowMenuGroup> children, got 0.'
        ],
        [
            '9 items',
            <OverflowMenu key="a">{items(9)}</OverflowMenu>,
            '<OverflowMenu> needs 1 to 8 <LinkMenuItem> or <OverflowMenuGroup> children, got 9.'
        ],
        [
            '9 items across two groups',
            <OverflowMenu key="a">
                <OverflowMenuGroup>{items(5)}</OverflowMenuGroup>
                <OverflowMenuGroup>{items(4)}</OverflowMenuGroup>
            </OverflowMenu>,
            'The <OverflowMenu> holds 9 <LinkMenuItem>s across its groups (5 + 4). Discord allows 8 across all of them.'
        ],
        [
            'an empty group',
            <OverflowMenu key="a">
                <OverflowMenuGroup>{[]}</OverflowMenuGroup>
                <OverflowMenuGroup>{items(1)}</OverflowMenuGroup>
            </OverflowMenu>,
            '<OverflowMenuGroup> needs 1 to 8 <LinkMenuItem> children, got 0.'
        ],
        [
            'an empty group label',
            <OverflowMenu key="a">
                <OverflowMenuGroup label="">{items(1)}</OverflowMenuGroup>
            </OverflowMenu>,
            'The <OverflowMenuGroup> label is empty. Give it some text or leave it out.'
        ],
        [
            'a group label over 80 characters',
            <OverflowMenu key="a">
                <OverflowMenuGroup label={'L'.repeat(81)}>{items(1)}</OverflowMenuGroup>
            </OverflowMenu>,
            "The <OverflowMenuGroup> label is 81 characters, 1 over Discord's limit of 80."
        ],
        [
            'items next to groups',
            <OverflowMenu key="a">
                <LinkMenuItem url={URL} label="Guide" />
                <OverflowMenuGroup>{items(1)}</OverflowMenuGroup>
            </OverflowMenu>,
            "<OverflowMenu> can't mix <LinkMenuItem> and <OverflowMenuGroup> children. Wrap the loose <LinkMenuItem>s in an <OverflowMenuGroup>."
        ]
    ])('rejects a menu with %s', (_label, menu, message) => {
        expectEmbedError(() => toComponentEmbed(inRow(menu)), message);
    });

    it('takes one of the five places in a row', () => {
        const buttons = Array.from({ length: 5 }, (_, index) => <LinkButton key={index} url={URL} label="go" />);

        expectEmbedError(
            () =>
                toComponentEmbed(
                    inRow(
                        <>
                            {buttons}
                            <OverflowMenu>{items(1)}</OverflowMenu>
                        </>
                    )
                ),
            '<ActionRow> needs 1 to 5 <LinkButton> or <OverflowMenu> children, got 6.'
        );
    });

    it('rejects a menu item outside a menu', () => {
        expectEmbedError(
            () => toComponentEmbed(<Container>{items(1)}</Container>),
            "<LinkMenuItem> can't go straight inside a <Container>. Put it in an <OverflowMenu>."
        );
    });

    it('counts the menu and each of its items toward the 40, but not the groups', () => {
        // 29 texts plus the container, row, menu, and 8 items make 40 because the 2 groups don't count
        const embed = (textCount: number): EmbedElement => (
            <Container>
                {Array.from({ length: textCount }, (_, index) => (
                    <TextDisplay key={index}>{index}</TextDisplay>
                ))}
                <ActionRow>
                    <OverflowMenu>
                        <OverflowMenuGroup>{items(4)}</OverflowMenuGroup>
                        <OverflowMenuGroup>{items(4)}</OverflowMenuGroup>
                    </OverflowMenu>
                </ActionRow>
            </Container>
        );

        expect(() => toComponentEmbed(embed(29))).not.toThrow();
        expectEmbedError(() => toComponentEmbed(embed(30)), 'This component embed has 41 components.');
    });

    it('round-trips a menu through fromPayload', () => {
        const payload = {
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
                                                url: URL,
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
        };

        expect(toComponentEmbed(fromPayload(payload))).toEqual(payload);
    });

    it.each([
        ['a custom id item', { type: 26, style: 1, custom_id: 'pick', label: 'Pick' }, 'This one has style 1.'],
        ['an item without a style', { type: 26, url: URL, label: 'Guide' }, "This one doesn't have a style."]
    ])('rejects %s in JSON', (_label, item, style) => {
        const fromJson = fromPayload as (payload: unknown) => EmbedElement;
        const payload = {
            component: {
                type: 17,
                components: [{ type: 1, components: [{ type: 25, groups: [{ components: [item] }] }] }]
            }
        };

        const error = thrownBy(() => fromJson(payload));

        expect(error.path).toEqual([
            'component',
            'components',
            '0',
            'components',
            '0',
            'groups',
            '0',
            'components',
            '0'
        ]);
        expect(error.message.split('\nFound at')[0]).toBe(
            `A component embed only takes link menu items, which have style 3 and a url. ${style}`
        );
    });
});
