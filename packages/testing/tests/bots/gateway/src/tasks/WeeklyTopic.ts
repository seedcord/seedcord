import { RegisterTask, Task } from '@seedcord/plugin-tasks/gateway';

@RegisterTask('0 9 * * 1')
export class WeeklyTopic extends Task {
    public async execute(): Promise<void> {
        const { cache } = this.core.bot.client.channels;
        const topics = cache.find((channel) => 'name' in channel && channel.name === 'topics');
        if (topics?.isSendable()) await topics.send('What are you working on this week?');
    }
}
