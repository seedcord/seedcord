import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
    worker: {
        name: 'testing-edge-number-timers',
        // don't use a later date because the global setTimeout() would then return an object
        compatibilityDate: '2026-02-09',
        compatibilityFlags: ['nodejs_compat'],
        env: { DISCORD_BOT_TOKEN: bindings.secret() }
    }
});
