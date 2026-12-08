import { createServer } from 'node:http';

import { HttpStatus } from '@seedcord/utils/internal/http';

import { listen } from '#tests/utils/listen';

import type { IncomingHttpHeaders } from 'node:http';
import type { ValueOf } from 'type-fest';

interface Export {
    readonly path: string;
    readonly headers: IncomingHttpHeaders;
    /** The OTLP JSON that the exporter sent. */
    readonly body: string;
}

export interface FakeCollector extends AsyncDisposable {
    /** The collector's base address, for `endpoint` or an `OTEL_EXPORTER_OTLP_*` env var. */
    readonly url: string;
    /** In the order the plugin sent them. */
    readonly exports: readonly Export[];
}

// a 400 fails an export at once. the exporter retries a refused connection until it times out
export async function startFakeCollector(status: ValueOf<typeof HttpStatus> = HttpStatus.Ok): Promise<FakeCollector> {
    const exports: Export[] = [];
    const server = createServer((request, response) => {
        let body = '';
        request.setEncoding('utf8');
        request.on('data', (chunk: string) => (body += chunk));
        request.on('end', () => {
            exports.push({ path: request.url ?? '', headers: request.headers, body });
            response.writeHead(status).end();
        });
    });
    const url = await listen(server);
    return { url, exports, [Symbol.asyncDispose]: () => server[Symbol.asyncDispose]() };
}
