import { Plugin, SlashHandler, SlashRoute } from '@seedcord/gateway';

import type { Tags } from './Tags';

@SlashRoute('tag-save')
export class SaveTagHandler extends SlashHandler<'tag-save'> {
    public async execute(): Promise<void> {
        const name = this.options.getString('name');
        await Plugin.of<Tags>(this).save(name, this.options.getString('text'));
        await this.reply(`Saved the tag ${name}.`);
    }
}
