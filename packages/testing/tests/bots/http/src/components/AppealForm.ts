import { ButtonBuilder } from '@discordjs/builders';
import { BuilderComponent, CustomId, RowComponent } from '@seedcord/http';
import { ButtonStyle, TextInputStyle } from 'discord-api-types/payloads';

const MAX_ATTEMPTS = 9;

export const OpenAppeal = new CustomId('appeal-open').int('attempt', 1, MAX_ATTEMPTS);
export const SendAppeal = new CustomId('appeal-send').int('attempt', 1, MAX_ATTEMPTS);

export class AppealForm extends BuilderComponent<'modal'> {
    constructor(attempt: number) {
        super('modal');
        this.instance
            .setCustomId(SendAppeal.encode({ attempt }))
            .setTitle('Appeal')
            .addLabelComponents((label) =>
                label
                    .setLabel('Reason')
                    .setTextInputComponent((input) =>
                        input.setCustomId('reason').setStyle(TextInputStyle.Paragraph).setMinLength(5)
                    )
            );
    }
}

export class AppealRow extends RowComponent<'actions'> {
    constructor(attempt: number) {
        super('actions');
        this.instance.addComponents(
            new ButtonBuilder()
                .setCustomId(OpenAppeal.encode({ attempt }))
                .setLabel('Write appeal')
                .setStyle(ButtonStyle.Primary)
        );
    }
}
