import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { isInteractive } from '#src/misc/isInteractive';

const original = {
    stdin: process.stdin.isTTY,
    stdout: process.stdout.isTTY,
    columns: process.stdout.columns
};

afterEach(() => {
    process.stdin.isTTY = original.stdin;
    process.stdout.isTTY = original.stdout;
    process.stdout.columns = original.columns;
    vi.unstubAllEnvs();
});

// the suite itself can run on a CI runner
function outsideCI(): void {
    vi.stubEnv('CI', '');
    vi.stubEnv('GITHUB_ACTIONS', '');
}

describe('isInteractive', () => {
    it.each([
        ['a real terminal outside CI', true, true, {}, true],
        ['piped input', false, true, {}, false],
        ['redirected output', true, false, {}, false],
        ['CI on a full TTY', true, true, { CI: '1' }, false],
        ['a CI provider that leaves CI unset', true, true, { GITHUB_ACTIONS: 'true' }, false]
    ])('with %s it is %s', (_, stdin, stdout, env: Record<string, string>, expected) => {
        outsideCI();
        for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
        process.stdin.isTTY = stdin;
        process.stdout.isTTY = stdout;
        process.stdout.columns = 80;

        expect(isInteractive()).toBe(expected);
    });

    it('is false for a pty that reports zero columns', () => {
        outsideCI();
        process.stdin.isTTY = true;
        process.stdout.isTTY = true;
        process.stdout.columns = 0;

        expect(isInteractive()).toBe(false);
    });
});
