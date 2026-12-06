import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { Prompter } from '#src/Prompter';
import { KEY } from '#src/PromptTerminal';
import { KeyboardStdin, ScreenStdout } from '#src/terminalStubs';
import { UsageRun } from '#src/usage/UsageRun';

import { consent, freshMachine, onTerminal } from './freshMachine';

import type { UsageOutput } from '#src/usage/UsageRun';

class RecordedOutput implements UsageOutput {
    public readonly lines: string[] = [];
    public readonly answers: [string, string][] = [];

    public line(text = ''): void {
        this.lines.push(text);
    }

    public answer(label: string, shown: string): void {
        this.answers.push([label, shown]);
    }
}

const OPTIONS = { command: 'build', version: '1.2.3' } as const;

beforeEach(async () => {
    await freshMachine();
    onTerminal();
});

describe('UsageRun.ask', () => {
    it('prints the note once before an answer is saved for this machine', async () => {
        const output = new RecordedOutput();

        await new UsageRun(consent(), OPTIONS).ask('note', output);
        await new UsageRun(consent(), OPTIONS).ask('note', output);

        expect(output.lines.filter((line) => line.includes('seedcord telemetry enable'))).toHaveLength(1);
    });

    it('shows a sample event, then saves the answer and writes its row', async () => {
        await using stdin = new KeyboardStdin();
        await using stdout = new ScreenStdout({ rows: 40, columns: 100 });
        const output = new RecordedOutput();

        const asked = new UsageRun(consent(), OPTIONS, new Prompter({ stdin, stdout })).ask('prompt', output);
        await vi.waitFor(async () => expect(await stdout.screen()).toContain('"command": "build"'));
        await stdin.press(KEY.down);
        await stdin.press(KEY.enter);
        await asked;

        expect([output.answers, consent().reason()]).toEqual([[['usage data', 'yes']], 'accepted']);
    });

    it('saves a no when the person presses enter', async () => {
        await using stdin = new KeyboardStdin();
        await using stdout = new ScreenStdout({ rows: 40, columns: 100 });
        const output = new RecordedOutput();

        const asked = new UsageRun(consent(), OPTIONS, new Prompter({ stdin, stdout })).ask('prompt', output);
        await vi.waitFor(async () => expect(await stdout.screen()).toContain('No thanks'));
        await stdin.press(KEY.enter);
        await asked;

        expect([output.answers, consent().reason()]).toEqual([[['usage data', 'no']], 'declined']);
    });

    it('links the next guide from a prerelease', async () => {
        const output = new RecordedOutput();

        await new UsageRun(consent(), { command: 'build', version: '0.25.0-next.2' }).ask('note', output);

        expect(output.lines.join('\n')).toContain('next.seedcord.org/guide/tooling/telemetry');
    });

    it("skips the question on Ctrl+C and doesn't save an answer", async () => {
        await using stdin = new KeyboardStdin();
        await using stdout = new ScreenStdout({ rows: 40, columns: 100 });
        const output = new RecordedOutput();

        const asked = new UsageRun(consent(), OPTIONS, new Prompter({ stdin, stdout })).ask('prompt', output);
        await vi.waitFor(async () => expect(await stdout.screen()).toContain('Yes, share'));
        await stdin.press(KEY.ctrlC);
        await asked;

        expect([output.answers, consent().reason()]).toEqual([[], 'unanswered']);
    });
});
