import { RegisterTask, Task } from '@seedcord/plugin-tasks/gateway';

interface UnbanData {
    guildId: string;
    userId: string;
}

@RegisterTask()
export class Unban extends Task<UnbanData> {
    public async execute(): Promise<void> {
        const { guildId, userId } = this.data;
        const guild = await this.core.bot.client.guilds.fetch(guildId);
        await guild.bans.remove(userId);
    }
}
