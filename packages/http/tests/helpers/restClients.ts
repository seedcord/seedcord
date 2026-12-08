import { REST } from '@discordjs/rest';

import type { Mock } from 'vite-plus/test';

interface FakeRestClient {
    readonly post: Mock;
    readonly patch: Mock;
    readonly clearHashSweeper: Mock;
    readonly clearHandlerSweeper: Mock;
}

// tests/setup.ts swaps REST for a fake that lists every client in the order they were built
export function restClients(): FakeRestClient[] {
    const instances: unknown = Reflect.get(REST, 'instances');
    if (!Array.isArray(instances)) throw new TypeError('REST is the real client, tests/setup.ts mocks it');
    // justified: only the setup fake fills this list
    return instances as FakeRestClient[];
}

export function repliedText(): string {
    return JSON.stringify(restClients()[0]?.post.mock.calls[0]);
}
