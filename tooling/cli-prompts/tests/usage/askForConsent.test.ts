import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { Prompter } from '#src/Prompter';
import { KEY } from '#src/PromptTerminal';
import { KeyboardStdin, ScreenStdout } from '#src/terminalStubs';
import { askForConsent } from '#src/usage/askForConsent';
import { UsageReport } from '#src/usage/UsageReport';

import { consent, freshMachine } from './freshMachine';

beforeEach(async () => {
    await freshMachine();
});

afterEach(() => {
    vi.unstubAllEnvs();
});

describe('askForConsent', () => {
    it('shows what this machine would send, then saves No when the person presses enter', async () => {
        await using stdin = new KeyboardStdin();
        await using stdout = new ScreenStdout({ rows: 40, columns: 100 });
        const report = new UsageReport({ command: 'create', version: '1.2.3' });

        const asked = askForConsent(new Prompter({ stdin, stdout }), consent(), report);
        await vi.waitFor(async () => expect(await stdout.screen()).toContain('"command": "create"'));
        await stdin.press(KEY.enter);
        await asked;

        expect(consent().reason()).toBe('declined');
    });

    it('saves a yes', async () => {
        await using stdin = new KeyboardStdin();
        await using stdout = new ScreenStdout({ rows: 40, columns: 100 });

        const asked = askForConsent(
            new Prompter({ stdin, stdout }),
            consent(),
            new UsageReport({ command: 'dev', version: '1.2.3' })
        );
        await vi.waitFor(async () => expect(await stdout.screen()).toContain('Yes, share'));
        await stdin.press(KEY.down);
        await stdin.press(KEY.enter);
        await asked;

        expect(consent().reason()).toBe('accepted');
    });
});
