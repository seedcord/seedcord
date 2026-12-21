import type { EmbedElement, EmbedNode } from './element';
import type { APIMessageComponentEmoji, SeparatorSpacingSize, ThumbnailSize } from 'discord-api-types/v10';

export interface ContainerProps {
    /** The color of the bar on the left edge as an RGB integer like `0x5865f2`. */
    accentColor?: number;
    /** Blurs the whole card until someone clicks it. */
    spoiler?: boolean;
    children?: EmbedNode;
}

export interface TextDisplayProps {
    /**
     * Discord markdown. JSX turns a line break in your source into a space. Write `{'\n'}` where the markdown needs
     * a new line. A boolean, `null`, or `undefined` is skipped, like the `false` from `{isNew && ' (new)'}`.
     */
    children: TextChild;
}

type TextChild = string | number | boolean | null | undefined | readonly TextChild[];

export interface SectionProps {
    /** A {@link Thumbnail}, a {@link LinkButton}, or an {@link OverflowMenu}, shown to the right of the text. */
    accessory: EmbedElement;
    /** One to three {@link TextDisplay} elements. */
    children: EmbedNode;
}

/** Props for {@link MediaGalleryItem}. {@link ThumbnailProps} adds a size to them. */
export interface MediaProps {
    /**
     * An `http` or `https` URL that Discord fetches when it builds the preview. A thumbnail takes a PNG, GIF, JPEG,
     * WebP, or AVIF image. A gallery item also takes MP4, MOV, or WebM video.
     */
    url: string;
    /** Alt text. */
    description?: string;
    /** Hides the media behind a spoiler overlay. */
    spoiler?: boolean;
}

export interface ThumbnailProps extends MediaProps {
    /** Discord uses `'largeResponsive'` if you leave it out. */
    size?: Uncapitalize<keyof typeof ThumbnailSize>;
}

export interface MediaGalleryProps {
    /** One to ten {@link MediaGalleryItem} elements. */
    children: EmbedNode;
}

export interface SeparatorProps {
    /** Discord draws a line unless you pass `false`. */
    divider?: boolean;
    /** How much vertical space. Discord uses `'small'` when you leave it out. */
    spacing?: Uncapitalize<keyof typeof SeparatorSpacingSize>;
}

export interface ActionRowProps {
    /** One to five {@link LinkButton} or {@link OverflowMenu} elements. */
    children: EmbedNode;
}

export interface OverflowMenuProps {
    /**
     * One to eight {@link LinkMenuItem} elements, or {@link OverflowMenuGroup} elements that hold up to eight items between
     * them.
     */
    children: EmbedNode;
}

export interface OverflowMenuGroupProps {
    /** A heading over the group's items, up to 80 characters. */
    label?: string;
    /** One to eight {@link LinkMenuItem} elements. */
    children: EmbedNode;
}

export interface LinkMenuItemProps {
    /** An `http` or `https` URL, up to 512 characters. */
    url: string;
    /** Up to 80 characters. */
    label: string;
    /** A second line under the label, up to 100 characters. */
    description?: string;
    /** Pass `id` for a custom emoji and `name` for a Unicode one. */
    emoji?: LinkEmoji;
    disabled?: boolean;
}

export interface CollapsibleProps {
    /** One to ten {@link CollapsibleItem} elements. */
    children: EmbedNode;
}

export interface CollapsibleItemProps {
    /** The item's title, up to 100 characters. */
    label: string;
    /** A second line under the label, up to 100 characters. */
    description?: string;
    /** Opens the item by default. */
    expanded?: boolean;
    /**
     * At least one {@link TextDisplay}, {@link Section}, {@link MediaGallery}, {@link Separator}, or
     * {@link ActionRow}.
     */
    children: EmbedNode;
}

interface LinkButtonBase {
    url: string;
    disabled?: boolean;
}

type LinkEmoji = APIMessageComponentEmoji & ({ id: string } | { name: string });

/**
 * {@link LinkButton} needs a label, an emoji, or both. Pass `id` for a custom emoji and `name` for a Unicode one.
 */
export type LinkButtonProps = LinkButtonBase &
    ({ label: string; emoji?: LinkEmoji } | { label?: string; emoji: LinkEmoji });

/**
 * The root of every component embed. Wrap everything else in one, then pass it to {@link toComponentEmbed}. It
 * renders as `null` in your React page.
 *
 * @example
 * ```tsx
 * <Container accentColor={0xf8f6e8}>
 *     <TextDisplay># seedcord</TextDisplay>
 * </Container>
 * ```
 */
export function Container(_props: ContainerProps): null {
    return null;
}

/**
 * A block of Discord markdown. Every piece of text in a component embed must be inside one.
 *
 * @example
 * ```tsx
 * <TextDisplay>
 *     # **[{page.title}]({page.url})**{'\n'}
 *     {page.description}
 *     {page.isNew && ' (new)'}
 * </TextDisplay>
 * ```
 *
 * @example
 * ```tsx
 * // JSX reads a bare < as a tag. pass a custom emoji as a string
 * // an animated one is <a:name:id>
 * <TextDisplay>Built with {'<:seedcord:1538077321318236281>'} seedcord</TextDisplay>
 * ```
 */
export function TextDisplay(_props: TextDisplayProps): null {
    return null;
}

/**
 * Text with a thumbnail, a link button, or an overflow menu beside it.
 *
 * @example
 * ```tsx
 * <Section accessory={<LinkButton url="https://seedcord.org/guide" label="Read" />}>
 *     <TextDisplay>## The seedcord guide</TextDisplay>
 *     <TextDisplay>Build a typed Discord bot from the first command up.</TextDisplay>
 * </Section>
 * ```
 */
export function Section(_props: SectionProps): null {
    return null;
}

/**
 * A small image for a {@link Section}'s `accessory`.
 *
 * @example
 * ```tsx
 * <Section accessory={<Thumbnail url="https://seedcord.org/icon" description="The Materwelon mark" />}>
 *     <TextDisplay>## seedcord{'\n'}The whole Discord bot, typed end to end</TextDisplay>
 * </Section>
 * ```
 */
export function Thumbnail(_props: ThumbnailProps): null {
    return null;
}

/**
 * A grid of images and videos.
 *
 * @example
 * ```tsx
 * <MediaGallery>
 *     {page.screenshots.map((shot) => (
 *         <MediaGalleryItem key={shot.url} url={shot.url} description={shot.alt} />
 *     ))}
 * </MediaGallery>
 * ```
 */
export function MediaGallery(_props: MediaGalleryProps): null {
    return null;
}

/**
 * One image or video inside a {@link MediaGallery}.
 *
 * @example
 * ```tsx
 * // Discord blurs a spoiler until someone clicks it
 * <MediaGalleryItem url={page.ogImage} description={page.title} spoiler />
 * ```
 */
export function MediaGalleryItem(_props: MediaProps): null {
    return null;
}

/**
 * Vertical space between components, with an optional line.
 *
 * @example
 * ```tsx
 * <Separator spacing="large" divider={false} />
 * ```
 */
export function Separator(_props: SeparatorProps): null {
    return null;
}

/**
 * A row of link buttons and overflow menus.
 *
 * @example
 * ```tsx
 * <ActionRow>
 *     <LinkButton url="https://seedcord.org/guide" label="Guide" />
 *     <LinkButton url="https://seedcord.org/docs" label="Reference" />
 *     <LinkButton url="https://github.com/seedcord/seedcord" label="GitHub" />
 * </ActionRow>
 * ```
 */
export function ActionRow(_props: ActionRowProps): null {
    return null;
}

/**
 * A button that opens a menu of links. Put it in an {@link ActionRow}, where it takes one of the five places, or use
 * it as a {@link Section}'s `accessory`.
 *
 * @example
 * ```tsx
 * <OverflowMenu>
 *     <LinkMenuItem url="https://seedcord.org/guide" label="Guide" />
 *     <LinkMenuItem url="https://seedcord.org/docs" label="Docs" />
 * </OverflowMenu>
 * ```
 *
 * @example
 * ```tsx
 * // a group's label shows above its items
 * <OverflowMenu>
 *     <OverflowMenuGroup label="Learn">
 *         <LinkMenuItem url="https://seedcord.org/guide" label="Guide" description="Start here" />
 *     </OverflowMenuGroup>
 *     <OverflowMenuGroup label="Code">
 *         <LinkMenuItem url="https://github.com/seedcord/seedcord" label="GitHub" emoji={{ name: '🐙' }} />
 *     </OverflowMenuGroup>
 * </OverflowMenu>
 * ```
 */
export function OverflowMenu(_props: OverflowMenuProps): null {
    return null;
}

/**
 * A group of items in an {@link OverflowMenu}, with an optional heading.
 *
 * @example
 * ```tsx
 * <OverflowMenuGroup label="Learn">
 *     <LinkMenuItem url="https://seedcord.org/guide" label="Guide" />
 * </OverflowMenuGroup>
 * ```
 */
export function OverflowMenuGroup(_props: OverflowMenuGroupProps): null {
    return null;
}

/**
 * A link in an {@link OverflowMenu}. Discord allows only link items in a component embed.
 *
 * @example
 * ```tsx
 * <LinkMenuItem url="https://seedcord.org/docs" label="Docs" description="Every export" emoji={{ name: '📚' }} />
 * ```
 */
export function LinkMenuItem(_props: LinkMenuItemProps): null {
    return null;
}

/**
 * A list of items that someone can open and close. Put it straight inside the {@link Container}. It can't go
 * inside another collapsible.
 *
 * @example
 * ```tsx
 * <Collapsible>
 *     <CollapsibleItem label="New commands" expanded>
 *         <TextDisplay>- `/remind` sets a reminder</TextDisplay>
 *     </CollapsibleItem>
 *     <CollapsibleItem label="Fixes" description="v1.2.1">
 *         <TextDisplay>- `/ping` replies again</TextDisplay>
 *     </CollapsibleItem>
 * </Collapsible>
 * ```
 */
export function Collapsible(_props: CollapsibleProps): null {
    return null;
}

/**
 * One item in a {@link Collapsible}. Its children show when someone opens it.
 *
 * @example
 * ```tsx
 * <CollapsibleItem label="Screenshots">
 *     <MediaGallery>
 *         <MediaGalleryItem url="https://seedcord.org/dev.png" />
 *     </MediaGallery>
 * </CollapsibleItem>
 * ```
 */
export function CollapsibleItem(_props: CollapsibleItemProps): null {
    return null;
}

/**
 * A button that opens a URL. Discord allows only link buttons in a component embed.
 *
 * @example
 * ```tsx
 * <LinkButton url="https://seedcord.org/guide" label="Guide" emoji={{ name: '📖' }} />
 * ```
 *
 * @example
 * ```tsx
 * // a custom emoji takes its id. add animated: true for a gif
 * <LinkButton url="https://seedcord.org" label="seedcord" emoji={{ name: 'seedcord', id: '1538077321318236281' }} />
 * ```
 */
export function LinkButton(_props: LinkButtonProps): null {
    return null;
}
