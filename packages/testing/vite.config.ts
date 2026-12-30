import { createTsdownConfig } from '@seedcord/tsdown-config';
import { createViteConfig } from '@seedcord/vite-config';

const isRecording = process.env.RECORD_DISCORD === '1';

export default createViteConfig(import.meta.url, {
    test: {
        // only a recording run may write the snapshots because they hold real Discord's answers
        update: isRecording ? 'all' : 'none',
        projects: [
            {
                extends: true,
                // without the seedcord() plugin, a bot's test would call the real Discord
                test: {
                    name: 'kit',
                    include: ['tests/**/*.test.ts'],
                    exclude: ['tests/bots/**'],
                    // the seedcord() plugin sets this for a bot
                    fakeTimers: { fakeNodeBuiltins: true },
                    // vitest throws without this because the bots' projects have another maxWorkers
                    sequence: { groupOrder: 1 }
                }
            },
            './tests/bots/*/vitest.config.ts'
        ]
    },
    pack: createTsdownConfig({
        entry: ['src/index.ts', 'src/setup.index.ts', 'src/nodeSetup.index.ts', 'src/vitest.index.ts']
    })
});
