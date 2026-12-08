import { mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Envapter, FileSource } from 'envapt';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import { StateFolder } from '#src/StateFolder';

import type { StateFile } from '#src/StateFolder';

const quiet = { warn: () => undefined };

afterEach(() => {
    vi.unstubAllEnvs();
    Envapter.useSource(new FileSource());
});

async function tempDir(): Promise<string> {
    const tmp = await mkdtempDisposable(join(tmpdir(), 'seedcord-state-'));
    onTestFinished(() => tmp.remove());
    return tmp.path;
}

async function projectWith(contents: string): Promise<string> {
    const dir = await tempDir();
    await mkdir(join(dir, '.seedcord'));
    await writeFile(join(dir, '.seedcord', 'counter.json'), contents);
    return dir;
}

// read() and write() both fail when a folder sits at the file's path
async function projectWithFolderAtFile(): Promise<string> {
    const dir = await tempDir();
    await mkdir(join(dir, '.seedcord', 'counter.json'), { recursive: true });
    return dir;
}

const counter: StateFile<{ count: number }> = {
    name: 'counter.json',
    defaults: { count: 0 },
    parse: (raw) =>
        typeof raw === 'object' && raw !== null && 'count' in raw && typeof raw.count === 'number'
            ? { count: raw.count }
            : undefined,
    serialize: (value) => value
};

describe('StateFolder', () => {
    it('reads back what it wrote', async () => {
        const state = StateFolder.inProject(await tempDir(), quiet);

        state.write(counter, { count: 3 });

        expect(state.read(counter)).toEqual({ count: 3 });
    });

    it('reads the defaults before anything was written', async () => {
        const state = StateFolder.inProject(await tempDir(), quiet);

        expect(state.read(counter)).toEqual({ count: 0 });
    });

    it('reads the defaults from a file that is not json', async () => {
        const state = StateFolder.inProject(await projectWith('{ "count": 3'), quiet);

        expect(state.read(counter)).toEqual({ count: 0 });
    });

    it('reads the defaults when parse() returns undefined for the json', async () => {
        const state = StateFolder.inProject(await projectWith('{ "count": "3" }'), quiet);

        expect(state.read(counter)).toEqual({ count: 0 });
    });

    it('reads the defaults when the file cannot be read', async () => {
        const state = StateFolder.inProject(await projectWithFolderAtFile(), quiet);

        expect(state.read(counter)).toEqual({ count: 0 });
    });

    it('warns and continues when it cannot save a file', async () => {
        const warn = vi.fn();
        const state = StateFolder.inProject(await projectWithFolderAtFile(), { warn });

        state.write(counter, { count: 3 });

        expect(warn).toHaveBeenCalledWith(expect.stringContaining('counter.json'), expect.any(Error));
    });

    it('keeps user files in a seedcord folder under XDG_CONFIG_HOME', async () => {
        const configHome = await tempDir();
        vi.stubEnv('XDG_CONFIG_HOME', configHome);
        Envapter.useSource(new FileSource());

        StateFolder.forUser(quiet).write(counter, { count: 3 });

        expect(JSON.parse(await readFile(join(configHome, 'seedcord', 'counter.json'), 'utf8'))).toEqual({ count: 3 });
    });
});
