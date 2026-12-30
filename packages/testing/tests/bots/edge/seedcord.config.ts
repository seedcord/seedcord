import { defineConfig } from 'seedcord';

// the http bot's source, built for a Worker
export default defineConfig({ root: '../http/src', instance: './bot.ts', emojis: { dir: '../http/emojis' } });
