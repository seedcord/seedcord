import { resolve } from 'node:path';

import { Seedcord } from '@seedcord/http';

export default new Seedcord({
    bot: {
        interactions: { path: resolve(import.meta.dirname, './handlers') }
    },
    server: { port: 0 }
});
