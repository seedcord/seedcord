import { ButtonBuilder, CollapsibleItemBuilder, MenuActionItemBuilder, OverflowMenuBuilder } from '@discordjs/builders';
import {
    BuilderComponent,
    ButtonHandler,
    ButtonRoute,
    CustomId,
    MenuActionItemHandler,
    MenuActionItemRoute,
    ModalHandler,
    ModalRoute,
    RowComponent,
    SlashHandler,
    SlashRoute
} from '@seedcord/http';
import { ButtonStyle, MenuActionItemStyle, ThumbnailSize } from 'discord-api-types/v10';

import type { DecodedParams, ReplyResponse } from '@seedcord/http';

const SizeMenuId = new CustomId('showcase-size').oneOf('size', ['small', 'medium', 'large']);
const ColorButtonId = new CustomId('showcase-color');
const ColorFormId = new CustomId('showcase-form');
const COLOR_FIELD = 'color';

type CardSize = DecodedParams<typeof SizeMenuId.shape>['size'];

const SIZES = {
    small: ThumbnailSize.Small,
    medium: ThumbnailSize.Medium,
    large: ThumbnailSize.Large
} satisfies Record<CardSize, ThumbnailSize>;

const AVATAR = 'https://cdn.discordapp.com/embed/avatars/0.png';
const BLURPLE = 0x58_65_f2;
const HEX = 16;
const HEX_COLOR_DIGITS = 6;

class ShowcaseCard extends BuilderComponent<'section'> {
    constructor(size: CardSize) {
        super('section');

        this.instance
            .addTextDisplayComponents((text) => text.setContent(`Thumbnail size: **${size}**`))
            .setThumbnailAccessory((thumbnail) => thumbnail.setURL(AVATAR).setSize(SIZES[size]));
    }
}

class ShowcaseRules extends BuilderComponent<'collapsible'> {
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

class ShowcaseActions extends RowComponent<'actions'> {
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

class ColorForm extends BuilderComponent<'modal'> {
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

function showcase(size: CardSize): ReplyResponse {
    return {
        components: [new ShowcaseCard(size).component, new ShowcaseRules().component, new ShowcaseActions().component]
    };
}

@SlashRoute('showcase')
export class ShowcaseSlash extends SlashHandler<'showcase'> {
    public async execute(): Promise<void> {
        await this.reply(showcase('medium'));
    }
}

@MenuActionItemRoute(SizeMenuId)
export class ShowcaseSize extends MenuActionItemHandler<[typeof SizeMenuId]> {
    public async execute(): Promise<void> {
        await this.update(showcase(this.params.size));
    }
}

@ButtonRoute(ColorButtonId)
export class ShowcaseColor extends ButtonHandler<[typeof ColorButtonId]> {
    public async execute(): Promise<void> {
        await this.showModal(new ColorForm().component);
    }
}

@ModalRoute(ColorFormId)
export class ShowcaseColorSubmit extends ModalHandler<[typeof ColorFormId]> {
    public async execute(): Promise<void> {
        const color = this.fields.getPickedColor(COLOR_FIELD);
        const picked = color === null ? 'nothing' : `#${color.toString(HEX).padStart(HEX_COLOR_DIGITS, '0')}`;

        await this.reply(`You picked ${picked}.`);
    }
}
