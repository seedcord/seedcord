import { defineConfig } from 'seedcord';

export default defineConfig({
    root: './src',
    instance: './bot.ts',
    files: ['./locales'],
    preload: ['./preload.ts'],
    build: { start: './index.ts' }
});
