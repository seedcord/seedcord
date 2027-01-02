import { Seedcord } from '@seedcord/gateway';
import { Tasks } from '@seedcord/plugin-tasks';
import { GatewayIntentBits, Partials } from 'discord.js';

import { PollVote } from '#components/YesButton';

import { Vars } from './Vars';

export * from './Vars';

export const seedcord = new Seedcord({
    bot: {
        clientOptions: {
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMembers,
                GatewayIntentBits.GuildExpressions,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.GuildMessageTyping,
                GatewayIntentBits.GuildVoiceStates,
                GatewayIntentBits.MessageContent,
                GatewayIntentBits.DirectMessages
            ],
            partials: [Partials.Channel]
        },
        interactions: { path: './handlers', ignoreCustomIds: [PollVote] },
        commands: { path: './commands', guilds: [Vars.homeServer] },
        events: { path: './events' },
        emojis: { Banned: 'banned', Wave: ['wave', Vars.emojiServer] }
    }
}).attach('tasks', Tasks, { path: './tasks', timezone: 'UTC' });

export default seedcord;
