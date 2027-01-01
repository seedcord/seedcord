import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { Logger } from '#src/Logger';
import { LoggerChannelRegistry } from '#src/LoggerChannelRegistry';

import type { ILogSink, LogRecord, LoggerConfig } from '@seedcord/types';

class FakeSink<Kind extends ILogSink['kind']> implements ILogSink<Kind> {
    public readonly records: LogRecord[] = [];
    public constructor(public readonly kind: Kind) {}
    public onLog(record: LogRecord): void {
        this.records.push(record);
    }
}

const registry = LoggerChannelRegistry.instance;

beforeEach(() => registry.reset());

describe('Logger dispatch', () => {
    it('builds a record with level, message, label, channel, and args', () => {
        const sink = new FakeSink('console');
        registry.configure({ level: 'trace', console: sink });

        new Logger('Bot').info('pong sent', { user: '42' });

        expect(sink.records).toHaveLength(1);
        expect(sink.records[0]).toMatchObject({
            level: 'info',
            message: 'pong sent',
            label: 'Bot',
            channel: 'default',
            args: [{ user: '42' }]
        });
        expect(typeof sink.records[0]?.timestamp).toBe('number');
    });

    it('omits args when none are passed', () => {
        const sink = new FakeSink('console');
        registry.configure({ level: 'trace', console: sink });

        new Logger('Bot').info('bare');

        expect(sink.records[0]?.args).toBeUndefined();
    });

    it('routes withChannel, withLabel, and setChannel to the record', () => {
        const sink = new FakeSink('console');
        registry.configure({ level: 'trace', console: sink });

        const base = new Logger('Bot');
        base.withChannel('hmr').warn('a');
        base.setChannel('events');
        base.warn('b');
        base.withLabel('Cron').warn('c');

        expect(sink.records.map((r) => [r.label, r.channel])).toEqual([
            ['Bot', 'hmr'],
            ['Bot', 'events'],
            ['Cron', 'events']
        ]);
    });
});

describe('level gate', () => {
    it('filters out records below the global level', () => {
        const sink = new FakeSink('console');
        registry.configure({ level: 'warn', console: sink });

        const log = new Logger('X');
        log.error('e');
        log.warn('w');
        log.info('i');
        log.trace('t');

        expect(sink.records.map((r) => r.level)).toEqual(['error', 'warn']);
    });

    it('applies a per-channel level override', () => {
        const sink = new FakeSink('console');
        registry.configure({ level: 'info', console: sink, channels: { events: { level: 'trace' } } });

        new Logger('X', { channel: 'events' }).trace('verbose');
        new Logger('X').trace('dropped');

        expect(sink.records.map((r) => r.message)).toEqual(['verbose']);
    });

    it.each([
        { channel: 'events', built: 1, messages: ['took 3ms'] },
        { channel: 'default', built: 0, messages: [] }
    ])('builds a lazy trace $built times on the $channel channel', ({ channel, built, messages }) => {
        const sink = new FakeSink('console');
        registry.configure({ level: 'info', console: sink, channels: { events: { level: 'trace' } } });
        const message = vi.fn(() => 'took 3ms');

        new Logger('X', { channel }).traceLazy(message);

        expect(message).toHaveBeenCalledTimes(built);
        expect(sink.records.map((r) => r.message)).toEqual(messages);
    });

    it('dispatches a debug record under a trace floor', () => {
        const sink = new FakeSink('console');
        registry.configure({ level: 'trace', console: sink });

        new Logger('X').debug('dbg');

        expect(sink.records.map((r) => r.message)).toEqual(['dbg']);
    });
});

describe('default sinks', () => {
    it('adds sinks on top of the default console', () => {
        using consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const extra = new FakeSink('file');
        registry.configure({ level: 'trace', sinks: [extra] });

        new Logger('X').error('to both');

        expect(consoleError).toHaveBeenCalledOnce();
        expect(extra.records.map((r) => r.message)).toEqual(['to both']);
    });

    it('replaces the default console with the sink passed as console', () => {
        using consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const own = new FakeSink('console');
        registry.configure({ level: 'trace', console: own });

        new Logger('X').error('to own');

        expect(consoleError).not.toHaveBeenCalled();
        expect(own.records.map((r) => r.message)).toEqual(['to own']);
    });

    it('turns the console off with console: false', () => {
        using consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        registry.configure({ level: 'trace', console: false });

        new Logger('X').error('nowhere');

        expect(consoleError).not.toHaveBeenCalled();
    });
});

describe('channels', () => {
    it("adds a channel's sinks to the top-level ones, and the capture layer still receives", () => {
        const consoleSink = new FakeSink('console');
        const globalSink = new FakeSink('file');
        const channelSink = new FakeSink('file');
        const capture = new FakeSink('capture');
        registry.configure({
            level: 'trace',
            console: consoleSink,
            sinks: [globalSink],
            channels: { errors: { sinks: [channelSink] } }
        });
        registry.installSink(capture, { muteConsole: false });

        new Logger('X', { channel: 'errors' }).info('boom');
        new Logger('X').info('elsewhere');

        expect(consoleSink.records.map((r) => r.message)).toEqual(['boom', 'elsewhere']);
        expect(globalSink.records.map((r) => r.message)).toEqual(['boom', 'elsewhere']);
        expect(channelSink.records.map((r) => r.message)).toEqual(['boom']);
        expect(capture.records).toHaveLength(2);
    });

    it('sends a record once to a sink listed both at the top level and on its channel', () => {
        const shared = new FakeSink('file');
        registry.configure({
            level: 'trace',
            console: false,
            sinks: [shared],
            channels: { errors: { sinks: [shared] } }
        });

        new Logger('X', { channel: 'errors' }).info('boom');

        expect(shared.records.map((r) => r.message)).toEqual(['boom']);
    });

    it('uses the top-level sinks for a channel that is set to undefined', () => {
        const consoleSink = new FakeSink('console');
        // justified: a bot without exactOptionalPropertyTypes can pass undefined here
        const channels = { errors: undefined } as unknown as NonNullable<LoggerConfig['channels']>;
        registry.configure({ level: 'trace', console: consoleSink, channels });

        new Logger('X', { channel: 'errors' }).info('boom');

        expect(consoleSink.records.map((r) => r.message)).toEqual(['boom']);
    });

    it("turns off a default for one channel with that channel's console or file key", () => {
        const consoleSink = new FakeSink('console');
        const fileSink = new FakeSink('file');
        registry.configure({
            level: 'trace',
            console: consoleSink,
            file: fileSink,
            channels: { hmr: { console: false }, events: { file: false } }
        });

        new Logger('X', { channel: 'hmr' }).info('hmr');
        new Logger('X', { channel: 'events' }).info('events');

        expect(consoleSink.records.map((r) => r.message)).toEqual(['events']);
        expect(fileSink.records.map((r) => r.message)).toEqual(['hmr']);
    });
});

describe('two layers and muteConsole', () => {
    it('capture sinks always receive, config console sinks skip while muted', () => {
        const consoleSink = new FakeSink('console');
        const fileSink = new FakeSink('file');
        const capture = new FakeSink('capture');
        registry.configure({ level: 'trace', console: consoleSink, file: fileSink });
        registry.installSink(capture, { muteConsole: true });

        new Logger('X').info('hi');

        expect(consoleSink.records).toHaveLength(0);
        expect(fileSink.records).toHaveLength(1);
        expect(capture.records).toHaveLength(1);
    });

    it('un-mutes the console once the muting capture disposes', () => {
        const consoleSink = new FakeSink('console');
        registry.configure({ level: 'trace', console: consoleSink });
        const handle = registry.installSink(new FakeSink('capture'), { muteConsole: true });

        new Logger('X').info('muted');
        handle.dispose();
        new Logger('X').info('shown');

        expect(consoleSink.records.map((r) => r.message)).toEqual(['shown']);
    });

    it('leaves the console unmuted when muteConsole is not passed', () => {
        const consoleSink = new FakeSink('console');
        registry.configure({ level: 'trace', console: consoleSink });
        registry.installSink(new FakeSink('capture'));

        new Logger('X').info('shown');
        expect(consoleSink.records.map((r) => r.message)).toEqual(['shown']);
    });
});

describe('configure and reset', () => {
    it('full-replaces the config layer', () => {
        const first = new FakeSink('console');
        const second = new FakeSink('console');
        registry.configure({ level: 'trace', console: first });
        registry.configure({ level: 'trace', console: second });

        new Logger('X').info('hi');

        expect(first.records).toHaveLength(0);
        expect(second.records).toHaveLength(1);
    });

    it('reset clears config and capture layers', () => {
        const sink = new FakeSink('console');
        const capture = new FakeSink('capture');
        registry.configure({ level: 'trace', console: sink });
        registry.installSink(capture, { muteConsole: false });

        registry.reset();
        new Logger('X').info('after reset');

        expect(sink.records).toHaveLength(0);
        expect(capture.records).toHaveLength(0);
    });

    it('delegates Logger.configure to the registry', () => {
        const sink = new FakeSink('console');
        Logger.configure({ level: 'trace', console: sink });

        new Logger('X').info('via static');

        expect(sink.records.map((r) => r.message)).toEqual(['via static']);
    });

    it('disposes a global sink evicted on reconfigure', () => {
        const dispose = vi.fn();
        registry.configure({ level: 'trace', console: { kind: 'console', onLog: () => undefined, dispose } });
        registry.configure({ level: 'trace', console: false });

        expect(dispose).toHaveBeenCalledOnce();
    });

    it('disposes a channel-override sink removed on reconfigure', () => {
        const dispose = vi.fn();
        const channelSink: ILogSink<'file'> = { kind: 'file', onLog: () => undefined, dispose };
        registry.configure({ level: 'trace', console: false, channels: { errors: { sinks: [channelSink] } } });
        registry.configure({ level: 'trace', console: false });

        expect(dispose).toHaveBeenCalledOnce();
    });

    it('keeps a sink reused across configures open', () => {
        const dispose = vi.fn();
        const shared: ILogSink<'console'> = { kind: 'console', onLog: () => undefined, dispose };
        registry.configure({ level: 'trace', console: shared });
        registry.configure({ level: 'trace', console: shared });

        expect(dispose).not.toHaveBeenCalled();
    });

    it('disposes config sinks and capture sinks on reset', () => {
        const dispose = vi.fn();
        registry.configure({ level: 'trace', sinks: [{ kind: 'file', onLog: () => undefined, dispose }] });
        registry.installSink({ kind: 'capture', onLog: () => undefined, dispose });
        registry.reset();

        expect(dispose).toHaveBeenCalledTimes(2);
    });
});

describe('dispatch re-entrancy', () => {
    it('does not dispatch to a capture sink installed during the same dispatch', () => {
        const late = new FakeSink('capture');
        const installer: ILogSink = {
            kind: 'capture',
            onLog: () => void registry.installSink(late, { muteConsole: false })
        };
        registry.configure({ level: 'trace', console: false });
        registry.installSink(installer, { muteConsole: false });

        new Logger('X').info('first');

        expect(late.records).toHaveLength(0);
    });

    it('reaches a capture a config sink installs mid-dispatch', () => {
        const late = new FakeSink('capture');
        const installer: ILogSink<'console'> = {
            kind: 'console',
            onLog: () => void registry.installSink(late, { muteConsole: false })
        };
        registry.configure({ level: 'trace', console: installer });

        new Logger('X').info('first');

        expect(late.records.map((r) => r.message)).toEqual(['first']);
    });
});

describe('disposable handle', () => {
    it('uninstalls and disposes the capture sink on scope exit via using', () => {
        const capture = Object.assign(new FakeSink('capture'), { dispose: vi.fn() });
        registry.configure({ level: 'trace', console: false });
        {
            using _handle = registry.installSink(capture, { muteConsole: false });
            new Logger('X').info('inside');
        }
        new Logger('X').info('after');

        expect(capture.records.map((r) => r.message)).toEqual(['inside']);
        expect(capture.dispose).toHaveBeenCalledOnce();
    });

    it('disposes a capture sink that is still installed when the registry closes', async () => {
        const dispose = vi.fn();
        registry.installSink({ kind: 'capture', onLog: () => undefined, dispose });

        await registry.close();

        expect(dispose).toHaveBeenCalledOnce();
    });
});

class ThrowingSink implements ILogSink {
    public readonly kind = 'console';
    public calls = 0;
    public onLog(): void {
        this.calls++;
        throw new Error('sink exploded');
    }
}

class RejectingSink implements ILogSink {
    public readonly kind = 'console';
    // eslint-disable-next-line @typescript-eslint/require-await -- an async method that rejects is the case under test
    public async onLog(): Promise<void> {
        throw new Error('sink exploded later');
    }
}

describe('a sink that throws', () => {
    it('keeps the throw away from whatever logged', () => {
        registry.configure({ level: 'trace', console: new ThrowingSink() });

        expect(() => new Logger('Bot').info('ping')).not.toThrow();
    });

    it('still reaches the sinks after it', () => {
        const healthy = new FakeSink('file');
        registry.configure({ level: 'trace', console: new ThrowingSink(), sinks: [healthy] });

        new Logger('Bot').info('ping');

        expect(healthy.records.map((r) => r.message)).toEqual(['ping']);
    });

    it('keeps a throwing config sink away from the captures', () => {
        const capture = new FakeSink('capture');
        registry.configure({ level: 'trace', console: new ThrowingSink() });
        registry.installSink(capture);

        new Logger('Bot').info('ping');

        expect(capture.records).toHaveLength(1);
    });

    it('stops sending records to a sink that threw', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const broken = new ThrowingSink();
        registry.configure({ level: 'trace', console: broken });

        new Logger('Bot').info('first');
        new Logger('Bot').info('second');
        new Logger('Bot').info('third');

        expect(broken.calls).toBe(1);
        consoleError.mockRestore();
    });

    it('keeps the healthy sinks running after a neighbour is removed', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const healthy = new FakeSink('file');
        registry.configure({ level: 'trace', console: new ThrowingSink(), sinks: [healthy] });

        new Logger('Bot').info('first');
        new Logger('Bot').info('second');

        expect(healthy.records.map((r) => r.message)).toEqual(['first', 'second']);
        consoleError.mockRestore();
    });

    it('reports an async sink that rejects, and reports it once', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        registry.configure({ level: 'trace', console: new RejectingSink() });

        new Logger('Bot').info('first');
        new Logger('Bot').info('second');

        await vi.waitFor(() => {
            expect(consoleError).toHaveBeenCalledTimes(1);
        });
        expect(consoleError.mock.calls[0]?.[0]).toContain('a log sink threw');
    });
});
