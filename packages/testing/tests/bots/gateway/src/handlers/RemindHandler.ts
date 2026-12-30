import { SlashHandler, SlashRoute } from '@seedcord/gateway';

@SlashRoute('remind')
export class RemindHandler extends SlashHandler<'remind'> {
    public async execute(): Promise<void> {
        await this.defer();
        const seconds = this.options.getInteger('seconds');
        // a deliberate bug. the bot never answers when seconds is 0
        if (seconds > 0) setTimeout(() => void this.edit('Time is up!'), seconds * 1000);
    }
}
