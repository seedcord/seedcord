import { seedcord } from '@seedcord/testing/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [seedcord({ root: import.meta.dirname })],
    test: { name: 'edge bot', root: import.meta.dirname, include: ['../http/tests/**/*.test.ts'] }
});
