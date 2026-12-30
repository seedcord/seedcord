import { Seedcord } from '@seedcord/gateway';
import { GatewayIntentBits } from 'discord.js';

export const seedcord = new Seedcord({
    bot: { clientOptions: { intents: [GatewayIntentBits.Guilds] } }
});

export default seedcord;
