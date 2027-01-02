import { setTimeout as sleep } from 'node:timers/promises';

import { TextDisplayBuilder } from '@discordjs/builders';
import { ButtonHandler, ButtonRoute, SlashHandler, SlashRoute } from '@seedcord/http';
import { Routes } from 'discord-api-types/v10';

import { UndoClose, UndoRow } from '#components/UndoRow';

const UNDO_MS = 10 * 1000;
const DATABASE_MS = 300;

const undone = new Set<string>();
const text = (content: string): TextDisplayBuilder => new TextDisplayBuilder().setContent(content);

@SlashRoute('close')
export class CloseHandler extends SlashHandler<'close'> {
    public async execute(): Promise<void> {
        const { id } = this.event.channel;
        await this.reply({ components: [text('This channel closes in 10 seconds.'), new UndoRow().component] });
        await sleep(UNDO_MS);
        if (!undone.delete(id)) await this.core.rest.delete(Routes.channel(id));
    }
}

@ButtonRoute(UndoClose)
export class UndoCloseHandler extends ButtonHandler<[typeof UndoClose]> {
    public async execute(): Promise<void> {
        await this.deferUpdate();
        undone.add(this.event.channel.id);
        await sleep(DATABASE_MS);
        await this.edit({ components: [text('This channel stays open.')] });
    }
}
