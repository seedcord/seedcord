import { codeBlock, PREVIEW_EMOJI, PreviewCard, textFold } from '@seedcord/ui/cards/LinkPreview';
import { toComponentEmbed } from 'discord-component-embed';

import { cardJsx } from './cardJsx';

import type { PreviewCardProps, PreviewFold } from '@seedcord/ui/cards/LinkPreview';
import type { Except } from 'type-fest';

const YOU_ARE_HERE = '{/* you are here */}';

const foldsWith = (source: string): PreviewFold[] => [
    textFold('How this card is made', source),
    textFold(
        'Works with any framework',
        'React, Preact, Vue, Svelte, Astro, Solid, and anything else that can put a `<script>` tag in your HTML. Plain HTML works as well.'
    ),
    textFold('Check your own card', codeBlock('npx discord-component-embed check https://your.site', 'sh'))
];

/** The parts that only the card of `discord-component-embed` has. One of its folds shows the JSX of the card itself. */
export function withEmbedPackageParts(card: Except<PreviewCardProps, 'folds'>): PreviewCardProps {
    const own: PreviewCardProps = {
        ...card,
        body: 'Show your own card when someone shares your link on Discord. Yes, like this one.',
        bannerUrl: 'https://cdn.seedcord.org/assets/discord-component-embed.webp',
        credit: {
            emoji: PREVIEW_EMOJI.discord,
            label: "Discord's Embed Debugger",
            url: 'https://discord.com/developers/embeds'
        }
    };
    const { component } = toComponentEmbed(<PreviewCard {...own} folds={[foldsWith(YOU_ARE_HERE)]} />);
    return { ...own, folds: [foldsWith(codeBlock(cardJsx(component), 'tsx'))] };
}
