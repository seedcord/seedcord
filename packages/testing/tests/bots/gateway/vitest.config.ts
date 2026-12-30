import { seedcord } from '@seedcord/testing/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [seedcord({ root: import.meta.dirname })],
    test: { name: 'gateway bot', root: import.meta.dirname, setupFiles: ['./tests/setup.ts'] }
});
