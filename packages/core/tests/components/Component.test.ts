import { ButtonBuilder, OverflowMenuBuilder } from '@discordjs/builders';
import { CustomId } from '@seedcord/custom-id';
import { ButtonStyle, ComponentType } from 'discord-api-types/v10';
import { describe, expect, it, beforeEach } from 'vite-plus/test';

import { bindBotColor } from '#components/botColorHolder';
import { Colors } from '#components/colors';
import { BuilderComponent, RowComponent } from '#components/Component';
import { resolveColor } from '#components/resolveColor';

class TestEmbed extends BuilderComponent<'embed'> {
    constructor() {
        super('embed');
    }
}

class TestContainer extends BuilderComponent<'container'> {
    constructor() {
        super('container');
    }
}

class PresetContainer extends BuilderComponent<'container'> {
    constructor() {
        super('container');
        this.instance.setAccentColor(0xef_48_60);
    }
}

class PresetEmbed extends BuilderComponent<'embed'> {
    constructor() {
        super('embed');
        this.instance.setColor(0xef_48_60);
    }
}

describe('RowComponent actions', () => {
    it('holds a button and an overflow menu in one row', () => {
        class Controls extends RowComponent<'actions'> {
            constructor() {
                super('actions');
                this.instance.addComponents(
                    new ButtonBuilder()
                        .setCustomId(new CustomId('save').encode({}))
                        .setLabel('Save')
                        .setStyle(ButtonStyle.Primary),
                    new OverflowMenuBuilder().addGroups((group) =>
                        group.addComponents((item) =>
                            item.setCustomId(new CustomId('archive').encode({})).setLabel('Archive')
                        )
                    )
                );
            }
        }

        const row = new Controls().component.toJSON();

        expect(row.type).toBe(ComponentType.ActionRow);
        expect(row.components.map((child) => child.type)).toEqual([ComponentType.Button, ComponentType.OverflowMenu]);
    });
});

describe('BuilderComponent bot color', () => {
    beforeEach(() => {
        bindBotColor(() => undefined);
    });

    it('resolves a numeric color into a container accent', () => {
        bindBotColor(() => 0xfe_56_5a);
        expect(new TestContainer().component.data.accent_color).toBe(0xfe_56_5a);
    });

    it('resolves a named color into a container accent', () => {
        bindBotColor(() => 'Red');
        expect(new TestContainer().component.data.accent_color).toBe(Colors.Red);
    });

    it('applies the bot color to an embed', () => {
        bindBotColor(() => '#123456');
        expect(new TestEmbed().component.data.color).toBe(0x12_34_56);
    });

    it("doesn't set the container accent when no bot color is configured", () => {
        expect(new TestContainer().component.data.accent_color).toBeUndefined();
    });

    it('does not overwrite a color the subclass set in its own constructor', () => {
        bindBotColor(() => 0xfe_56_5a);
        expect(new PresetContainer().component.data.accent_color).toBe(0xef_48_60);
    });

    it("applies the default color to an embed only when the subclass didn't set one", () => {
        expect(new PresetEmbed().component.data.color).toBe(0xef_48_60);
        expect(new TestEmbed().component.data.color).toBe(resolveColor('Default'));
    });
});
