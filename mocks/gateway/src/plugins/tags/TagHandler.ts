import { Plugin, SlashHandler, SlashRoute } from '@seedcord/gateway';

import type { Tags } from './Tags';

@SlashRoute('tag')
export class TagHandler extends SlashHandler<'tag'> {
    public async execute(): Promise<void> {
        const name = this.options.getString('name');
        const text = await Plugin.of<Tags>(this).find(name);
        await this.reply(text ?? `There isn't a tag called ${name}.`);
    }
}
