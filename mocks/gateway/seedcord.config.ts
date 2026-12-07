import { defineConfig } from 'seedcord';

export default defineConfig({
    root: './src',
    instance: './bot.ts',
    files: ['./locales'],
    preload: ['./preload.ts', '@seedcord/plugin-otel/preload'],
    build: { start: './index.ts' }
});
