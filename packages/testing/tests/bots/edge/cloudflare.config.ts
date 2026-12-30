import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
    worker: {
        name: 'testing-edge',
        compatibilityDate: '2026-08-04',
        env: { DISCORD_BOT_TOKEN: bindings.secret() }
    }
});
