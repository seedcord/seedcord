import { once } from 'node:events';
import { createServer } from 'node:http';

import { SeedcordErrorCode } from '@seedcord/errors';
import { SeedcordError } from '@seedcord/errors/internal';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { Prompter } from '#src/Prompter';
import { KEY } from '#src/PromptTerminal';
import { KeyboardStdin, ScreenStdout } from '#src/terminalStubs';
import { usageEvent } from '#src/usage/usageEvent';
import { MAX_DURATION_MS } from '#src/usage/usageFields';
import { UsageReport } from '#src/usage/UsageReport';

import { consent, freshMachine } from './freshMachine';

import type { IncomingMessage, ServerResponse } from 'node:http';

beforeEach(async () => {
    await freshMachine();
    vi.stubEnv('SEEDCORD_TELEMETRY', '1');
});

afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

// a local stand-in for seedcord.org/telemetry. A test would send real usage data without it
async function endpoint(
    respond: (res: ServerResponse) => void = (res) => res.end()
): Promise<{ url: string; bodies: unknown[] }> {
    const bodies: unknown[] = [];
    const server = createServer((req: IncomingMessage, res) => {
        let text = '';
        req.on('data', (chunk: Buffer) => (text += chunk.toString()));
        req.on('end', () => {
            bodies.push(JSON.parse(text));
            respond(res);
        });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    onTestFinished(() => {
        server.closeAllConnections();
        server.close();
    });
    const address = server.address();
    if (address === null || typeof address === 'string') throw new TypeError('server has no port');
    return { url: `http://127.0.0.1:${address.port}/telemetry`, bodies };
}

describe('UsageReport', () => {
    it('posts one event with the error code and never the message', async () => {
        const server = await endpoint();
        const report = new UsageReport({ command: 'build', version: '1.2.3', endpoint: server.url });

        report.recordError(new SeedcordError(SeedcordErrorCode.MakeNoTemplates, ['/home/someone/secret-bot']));
        await report.finish(consent());

        expect(server.bodies).toHaveLength(1);
        const event = usageEvent.parse(server.bodies[0]);
        expect(event).toMatchObject({
            command: 'build',
            version: '1.2.3',
            errorCodes: [SeedcordErrorCode.MakeNoTemplates]
        });
        expect(JSON.stringify(server.bodies[0])).not.toContain('secret-bot');
    });

    it('reads the code from an error that the CLI rebuilt from workerd', async () => {
        const server = await endpoint();
        const report = new UsageReport({ command: 'dev', version: '1.2.3', endpoint: server.url });
        const revived = Object.assign(new Error('revived'), { code: SeedcordErrorCode.PortInUse });

        report.recordError(revived);
        report.recordError(revived);
        report.recordError(Object.assign(new Error('node'), { code: 'ENOENT' }));
        await report.finish(consent());

        expect(usageEvent.parse(server.bodies[0]).errorCodes).toEqual([SeedcordErrorCode.PortInUse]);
    });

    it('keeps the first 20 codes of a run that throws more, so the Worker still accepts the event', () => {
        const report = new UsageReport({ command: 'dev', version: '1.2.3' });
        const codes = Object.values(SeedcordErrorCode).filter((code) => typeof code === 'number');
        for (const code of codes.slice(0, 25)) report.recordError(Object.assign(new Error('revived'), { code }));

        const event = usageEvent.parse(report.event(null));

        expect(event.errorCodes).toEqual(codes.slice(0, 20));
    });

    it('caps the duration of a dev session that ran for days, so the Worker still accepts the event', () => {
        const now = vi.spyOn(performance, 'now').mockReturnValue(0);
        const report = new UsageReport({ command: 'dev', version: '1.2.3' });
        now.mockReturnValue(3 * MAX_DURATION_MS);

        expect(usageEvent.parse(report.event(null)).durationMs).toBe(MAX_DURATION_MS);
    });

    it('subtracts the time that a person spends on any prompt from the duration', async () => {
        await using stdin = new KeyboardStdin();
        await using stdout = new ScreenStdout({ rows: 10, columns: 80 });
        let now = 0;
        vi.spyOn(performance, 'now').mockImplementation(() => now);
        const report = new UsageReport({ command: 'build', version: '1.2.3' });

        const answered = new Prompter({ stdin, stdout }).confirm({ message: 'Deploy?' });
        await vi.waitFor(async () => expect(await stdout.screen()).toContain('Deploy?'));
        now = 5000;
        await stdin.press(KEY.enter);
        await answered;
        now = 6000;

        expect(report.event(null).durationMs).toBe(1000);
    });

    it('previews the project fields only after the config describes the project', () => {
        const report = new UsageReport({ command: 'build', version: '1.2.3' });
        const before = report.preview();

        report.describeProject({ transport: 'http', runtime: 'edge', plugins: [] });

        expect([Object.hasOwn(before, 'transport'), report.preview().transport]).toEqual([false, 'http']);
    });

    it("doesn't post when telemetry is off", async () => {
        const server = await endpoint();
        vi.stubEnv('SEEDCORD_TELEMETRY', '0');

        await new UsageReport({ command: 'build', version: '1.2.3', endpoint: server.url }).finish(consent());

        expect(server.bodies).toEqual([]);
    });

    it('stops waiting on an endpoint that never responds', async () => {
        const server = await endpoint(() => undefined);
        const started = performance.now();

        await new UsageReport({ command: 'build', version: '1.2.3', endpoint: server.url }).finish(consent());

        // the send times out after 1s. On a busy machine the whole suite can add a few seconds on top
        expect(performance.now() - started).toBeLessThan(5000);
        expect(server.bodies).toHaveLength(1);
    });

    it('prints the event to stderr in debug mode and keeps it off the network', async () => {
        const server = await endpoint();
        vi.stubEnv('SEEDCORD_TELEMETRY_DEBUG', 'true');
        const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

        await new UsageReport({ command: 'build', version: '1.2.3', endpoint: server.url }).finish(consent());

        expect(server.bodies).toEqual([]);
        expect(usageEvent.parse(JSON.parse(String(stderr.mock.calls[0]?.[0])))).toMatchObject({ command: 'build' });
    });
});
