import { setTimeout } from 'node:timers/promises';

import { ButtonHandler, ButtonRoute, Emojis, ModalHandler, ModalRoute, SlashHandler, SlashRoute } from '@seedcord/http';

import { AppealForm, AppealRow, OpenAppeal, SendAppeal } from '#components/AppealForm';

const DATABASE_MS = 20;

@SlashRoute('appeal')
export class AppealHandler extends SlashHandler<'appeal'> {
    public async execute(): Promise<void> {
        await this.defer({ ephemeral: true });
        await setTimeout(DATABASE_MS);
        await this.edit({ components: [new AppealRow(1).component] });
    }
}

@ButtonRoute(OpenAppeal)
export class OpenAppealHandler extends ButtonHandler<[typeof OpenAppeal]> {
    public async execute(): Promise<void> {
        await this.showModal(new AppealForm(this.params.attempt).component);
    }
}

@ModalRoute(SendAppeal)
export class SendAppealHandler extends ModalHandler<[typeof SendAppeal]> {
    public async execute(): Promise<void> {
        const reason = this.fields.getTextInputValue('reason');
        await this.reply(`${Emojis.Confirm.toString()} Appeal ${String(this.params.attempt)} sent: ${reason}`);
    }
}
