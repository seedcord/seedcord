import { mkdtempDisposable } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Envapter, FileSource } from 'envapt';
import { onTestFinished } from 'vite-plus/test';

import { StateFolder } from '#src/StateFolder';
import { UsageConsent } from '#src/usage/UsageConsent';

const quiet = { warn: () => undefined };

export async function freshMachine(): Promise<string> {
    const configHome = await mkdtempDisposable(join(tmpdir(), 'seedcord-usage-'));
    const saved = { ...process.env };
    const replaceEnv = (next: NodeJS.ProcessEnv): void => {
        // std-env reads this one object. This loop deletes every CI and agent var that std-env checks
        for (const key of Object.keys(process.env)) Reflect.deleteProperty(process.env, key);
        Object.assign(process.env, next);
    };
    replaceEnv({ PATH: saved.PATH, HOME: saved.HOME, XDG_CONFIG_HOME: configHome.path });
    onTestFinished(async () => {
        replaceEnv(saved);
        await configHome.remove();
    });
    return configHome.path;
}

// fakes a terminal because UsageConsent.shouldAsk() returns false without one
export function onTerminal(): void {
    const { stdin, stdout } = process;
    const original = { stdin: stdin.isTTY, stdout: stdout.isTTY, columns: stdout.columns };
    stdin.isTTY = true;
    stdout.isTTY = true;
    stdout.columns = 80;
    onTestFinished(() => {
        stdin.isTTY = original.stdin;
        stdout.isTTY = original.stdout;
        stdout.columns = original.columns;
    });
}

export function consent(): UsageConsent {
    // a fresh FileSource picks up what the test stubbed. envapt otherwise keeps the copy of process.env it made first
    // eslint-disable-next-line @eslint-react/rules-of-hooks, react-hooks/rules-of-hooks -- envapt's useSource binds a config source and isn't a React hook
    Envapter.useSource(new FileSource());
    return new UsageConsent(StateFolder.forUser(quiet));
}
