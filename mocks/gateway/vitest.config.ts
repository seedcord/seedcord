import { seedcord } from '@seedcord/testing/vitest';
import { defineConfig } from 'vitest/config';

export default defineConfig({ plugins: [seedcord()], test: { setupFiles: ['./tests/setup.ts'] } });
