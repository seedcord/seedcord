import { ButtonBuilder } from '@discordjs/builders';
import { CustomId, RowComponent } from '@seedcord/http';
import { ButtonStyle } from 'discord-api-types/payloads';

export const UndoClose = new CustomId('undo-close');

export class UndoRow extends RowComponent<'actions'> {
    constructor() {
        super('actions');
        this.instance.addComponents(
            new ButtonBuilder().setCustomId(UndoClose.encode({})).setLabel('Undo').setStyle(ButtonStyle.Secondary)
        );
    }
}
