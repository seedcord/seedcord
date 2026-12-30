import { SlashHandler, SlashRoute } from '@seedcord/http';

@SlashRoute('servers')
export class ServersHandler extends SlashHandler<'servers'> {
    public async execute(): Promise<void> {
        const { oauth } = this.core;
        const { id } = this.user;
        if ((await oauth.scopesOf(id)) === undefined) {
            await this.reply(oauth.loginUrl());
            return;
        }
        const guilds = await oauth.as(id).guilds();
        await this.reply(guilds.map(({ name, owner }) => `${name}${owner ? ' (yours)' : ''}`).join(', '));
    }
}
