/** @jsxImportSource react */
import { describe, expect, it } from 'vite-plus/test';

import {
    ActionRow,
    Collapsible,
    CollapsibleItem,
    Container,
    LinkButton,
    MediaGallery,
    MediaGalleryItem,
    Section,
    Separator,
    TextDisplay,
    Thumbnail,
    fromPayload,
    toComponentEmbed
} from '#src/index';

import { expectEmbedError } from './helpers';

import type { EmbedElement } from '#src/index';
import type { ReactElement } from 'react';

const IMAGE = 'https://example.com/image.png';

function inCollapsible(...items: ReactElement[]): ReactElement {
    return (
        <Container>
            <Collapsible>{items}</Collapsible>
        </Container>
    );
}

function texts(count: number): ReactElement[] {
    return Array.from({ length: count }, (_, index) => <TextDisplay key={index}>{index}</TextDisplay>);
}

describe('Collapsible', () => {
    it('writes each item with its label, description, expanded flag, and components', () => {
        const embed = toComponentEmbed(
            inCollapsible(
                <CollapsibleItem key="a" label="New content" description="v3.5" expanded>
                    <TextDisplay>**Bort:** a hoarder type hero</TextDisplay>
                    <Separator />
                    <ActionRow>
                        <LinkButton url="https://example.com" label="Read" />
                    </ActionRow>
                </CollapsibleItem>,
                <CollapsibleItem key="b" label="Fixes">
                    <Section accessory={<Thumbnail url={IMAGE} />}>
                        <TextDisplay>Cows can't stack anymore</TextDisplay>
                    </Section>
                    <MediaGallery>
                        <MediaGalleryItem url={IMAGE} />
                    </MediaGallery>
                </CollapsibleItem>
            )
        );

        expect(embed.component.components).toEqual([
            {
                type: 24,
                items: [
                    {
                        label: 'New content',
                        description: 'v3.5',
                        expanded: true,
                        components: [
                            { type: 10, content: '**Bort:** a hoarder type hero' },
                            { type: 14 },
                            {
                                type: 1,
                                components: [{ type: 2, style: 5, url: 'https://example.com', label: 'Read' }]
                            }
                        ]
                    },
                    {
                        label: 'Fixes',
                        components: [
                            {
                                type: 9,
                                components: [{ type: 10, content: "Cows can't stack anymore" }],
                                accessory: { type: 11, media: { url: IMAGE } }
                            },
                            { type: 12, items: [{ media: { url: IMAGE } }] }
                        ]
                    }
                ]
            }
        ]);
    });

    // @ts-expect-error a JS caller can still leave the label out
    const unlabeled = <CollapsibleItem key="a">{texts(1)}</CollapsibleItem>;

    it.each([
        ['no label', unlabeled, '<CollapsibleItem> needs a label.'],
        [
            'an empty label',
            <CollapsibleItem key="a" label="">
                {texts(1)}
            </CollapsibleItem>,
            '<CollapsibleItem> needs a label.'
        ],
        [
            'a label over 100 characters',
            <CollapsibleItem key="a" label={'L'.repeat(101)}>
                {texts(1)}
            </CollapsibleItem>,
            "The <CollapsibleItem> label is 101 characters, 1 over Discord's limit of 100."
        ],
        [
            'an empty description',
            <CollapsibleItem key="a" label="Details" description="">
                {texts(1)}
            </CollapsibleItem>,
            'The <CollapsibleItem> description is empty. Give it some text or leave it out.'
        ],
        [
            'a description over 100 characters',
            <CollapsibleItem key="a" label="Details" description={'d'.repeat(101)}>
                {texts(1)}
            </CollapsibleItem>,
            "The <CollapsibleItem> description is 101 characters, 1 over Discord's limit of 100."
        ],
        [
            'no components',
            <CollapsibleItem key="a" label="Details">
                {[]}
            </CollapsibleItem>,
            '<CollapsibleItem> needs at least one component.'
        ],
        [
            'a collapsible inside it',
            <CollapsibleItem key="a" label="Details">
                <Collapsible>
                    <CollapsibleItem label="Nested">{texts(1)}</CollapsibleItem>
                </Collapsible>
            </CollapsibleItem>,
            "<Collapsible> can't go inside a <CollapsibleItem>. Use a <TextDisplay>, <Section>, <MediaGallery>, <Separator>, or <ActionRow>."
        ],
        [
            'a container inside it',
            <CollapsibleItem key="a" label="Details">
                <Container>{texts(1)}</Container>
            </CollapsibleItem>,
            "<Container> can't go inside a <CollapsibleItem>. Use a <TextDisplay>, <Section>, <MediaGallery>, <Separator>, or <ActionRow>."
        ]
    ])('rejects an item with %s', (_label, item, message) => {
        expectEmbedError(() => toComponentEmbed(inCollapsible(item)), message);
    });

    it.each([0, 11])('rejects a collapsible with %i items', (count) => {
        const items = Array.from({ length: count }, (_, index) => (
            <CollapsibleItem key={index} label={`Item ${String(index)}`}>
                {texts(1)}
            </CollapsibleItem>
        ));

        expectEmbedError(
            () => toComponentEmbed(inCollapsible(...items)),
            `<Collapsible> needs 1 to 10 <CollapsibleItem> children, got ${String(count)}.`
        );
    });

    it('rejects an item outside a collapsible', () => {
        expectEmbedError(
            () =>
                toComponentEmbed(
                    <Container>
                        <CollapsibleItem label="Details">{texts(1)}</CollapsibleItem>
                    </Container>
                ),
            "<CollapsibleItem> can't go straight inside a <Container>. Put it in a <Collapsible>."
        );
    });

    it('counts the collapsible and the components in its items toward the 40, but not the items', () => {
        // 37 texts plus the container, heading, and collapsible make 40 because the 10 items don't count
        const spread = (total: number): ReactElement[] =>
            Array.from({ length: 10 }, (_, index) => (
                <CollapsibleItem key={index} label={`Item ${String(index)}`}>
                    {texts(Math.floor(total / 10) + (index < total % 10 ? 1 : 0))}
                </CollapsibleItem>
            ));
        const embed = (total: number): EmbedElement => (
            <Container>
                <TextDisplay># Patch notes</TextDisplay>
                <Collapsible>{spread(total)}</Collapsible>
            </Container>
        );

        expect(() => toComponentEmbed(embed(37))).not.toThrow();
        expectEmbedError(() => toComponentEmbed(embed(38)), 'This component embed has 41 components.');
    });

    it('counts gallery items inside a collapsible toward the 10', () => {
        const embed = (outside: number): EmbedElement => (
            <Container>
                <MediaGallery>
                    {Array.from({ length: outside }, (_, index) => (
                        <MediaGalleryItem key={index} url={IMAGE} />
                    ))}
                </MediaGallery>
                <Collapsible>
                    <CollapsibleItem label="More">
                        <MediaGallery>
                            {Array.from({ length: 5 }, (_, index) => (
                                <MediaGalleryItem key={index} url={IMAGE} />
                            ))}
                        </MediaGallery>
                    </CollapsibleItem>
                </Collapsible>
            </Container>
        );

        expect(() => toComponentEmbed(embed(5))).not.toThrow();
        expectEmbedError(
            () => toComponentEmbed(embed(6)),
            'The galleries in this component embed hold 11 items (6 + 5).'
        );
    });

    it('round-trips a collapsible through fromPayload', () => {
        const payload = {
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
        };

        expect(toComponentEmbed(fromPayload(payload))).toEqual(payload);
    });
});
