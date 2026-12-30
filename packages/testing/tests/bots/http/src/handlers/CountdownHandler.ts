import { SlashHandler, SlashRoute } from '@seedcord/http';

const DEFAULT_SECONDS = 10;

@SlashRoute('countdown')
export class CountdownHandler extends SlashHandler<'countdown'> {
    public async execute(): Promise<void> {
        await this.defer();
        const seconds = this.options.getInteger('seconds') ?? DEFAULT_SECONDS;
        await new Promise((resolve) => void setTimeout(resolve, seconds * 1000));
        await this.edit('Liftoff!');
    }
}
