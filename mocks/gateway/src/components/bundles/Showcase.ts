import { ButtonBuilder, CollapsibleItemBuilder, MenuActionItemBuilder, OverflowMenuBuilder } from '@discordjs/builders';
import { BuilderComponent, CustomId, RowComponent } from '@seedcord/gateway';
import { ButtonStyle, MenuActionItemStyle, ThumbnailSize } from 'discord.js';

import type { DecodedParams } from '@seedcord/gateway';

export const SizeMenuId = new CustomId('showcase-size').oneOf('size', ['small', 'medium', 'large']);
export const ColorButtonId = new CustomId('showcase-color');
export const ColorFormId = new CustomId('showcase-form');
export const COLOR_FIELD = 'color';

export type CardSize = DecodedParams<typeof SizeMenuId.shape>['size'];

const SIZES = {
    small: ThumbnailSize.Small,
    medium: ThumbnailSize.Medium,
    large: ThumbnailSize.Large
} satisfies Record<CardSize, ThumbnailSize>;

const AVATAR = 'https://cdn.discordapp.com/embed/avatars/0.png';
const BLURPLE = 0x58_65_f2;

export class ShowcaseCard extends BuilderComponent<'section'> {
    constructor(size: CardSize) {
        super('section');

        this.instance
            .addTextDisplayComponents((text) => text.setContent(`Thumbnail size: **${size}**`))
            .setThumbnailAccessory((thumbnail) => thumbnail.setURL(AVATAR).setSize(SIZES[size]));
    }
}

export class ShowcaseRules extends BuilderComponent<'collapsible'> {
    constructor() {
        super('collapsible');

        this.instance.addItems(
            this.rule('Be kind', 'No insults, no slurs.').setExpanded(true),
            this.rule('No spam', 'One message per question.')
        );
    }

    private rule(label: string, body: string): CollapsibleItemBuilder {
        return new CollapsibleItemBuilder().setLabel(label).addTextDisplayComponents((text) => text.setContent(body));
    }
}

export class ShowcaseActions extends RowComponent<'actions'> {
    constructor() {
        super('actions');

        this.instance.addComponents(
            new ButtonBuilder()
                .setCustomId(ColorButtonId.encode({}))
                .setLabel('Pick a color')
                .setStyle(ButtonStyle.Primary),
            new OverflowMenuBuilder().addGroups((group) =>
                group.addComponents(
                    this.size('small', 'Small thumbnail'),
                    this.size('medium', 'Medium thumbnail'),
                    this.size('large', 'Large thumbnail'),
                    new MenuActionItemBuilder()
                        .setStyle(MenuActionItemStyle.Link)
                        .setLabel('seedcord guide')
                        .setURL('https://seedcord.org/guide/')
                )
            )
        );
    }

    private size(size: CardSize, label: string): MenuActionItemBuilder {
        return new MenuActionItemBuilder().setCustomId(SizeMenuId.encode({ size })).setLabel(label);
    }
}

export class ColorForm extends BuilderComponent<'modal'> {
    constructor() {
        super('modal');

        this.instance
            .setCustomId(ColorFormId.encode({}))
            .setTitle('Pick a color')
            .addLabelComponents((label) =>
                label
                    .setLabel('Your color')
                    .setColorPickerComponent((picker) =>
                        picker.setCustomId(COLOR_FIELD).setRequired(false).setDefaultColor(BLURPLE)
                    )
            );
    }
}
