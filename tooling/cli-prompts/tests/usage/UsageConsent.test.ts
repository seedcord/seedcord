import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { Envapter, FileSource } from 'envapt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { consent, freshMachine, onTerminal } from './freshMachine';

let configHome: string;

beforeEach(async () => {
    configHome = await freshMachine();
    onTerminal();
});

afterEach(() => {
    vi.unstubAllEnvs();
});

async function storedAnswer(contents: unknown): Promise<void> {
    await mkdir(join(configHome, 'seedcord'), { recursive: true });
    await writeFile(join(configHome, 'seedcord', 'telemetry.json'), JSON.stringify(contents));
}

describe('UsageConsent', () => {
    it("doesn't send before anyone answers", () => {
        expect(consent().sends()).toBe(false);
    });

    it('sends after a yes and stops after a no', () => {
        consent().answer(true);
        expect(consent().sends()).toBe(true);

        consent().answer(false);
        expect(consent().sends()).toBe(false);
    });

    it('reuses the machine id for a second yes and deletes it on a no', () => {
        consent().answer(true);
        const first = consent().machineId;
        consent().answer(true);
        expect(consent().machineId).toBe(first);

        consent().answer(false);
        consent().answer(true);
        expect(consent().machineId).not.toBe(first);
    });

    it("doesn't send the machine id in CI", () => {
        consent().answer(true);
        vi.stubEnv('CI', '1');

        expect(consent().machineId).toBeNull();
    });

    it('turns off with DO_NOT_TRACK=1 whatever else is set', () => {
        consent().answer(true);
        vi.stubEnv('SEEDCORD_TELEMETRY', '1');
        vi.stubEnv('DO_NOT_TRACK', '1');

        expect(consent().sends()).toBe(false);
    });

    it.each(['1', 'true', 'YES', 'on'])('opts in with SEEDCORD_TELEMETRY=%s', (value) => {
        vi.stubEnv('SEEDCORD_TELEMETRY', value);

        expect(consent().sends()).toBe(true);
    });

    it.each(['0', 'false', 'No', 'off', 'disable'])('opts out with SEEDCORD_TELEMETRY=%s after a yes', (value) => {
        consent().answer(true);
        vi.stubEnv('SEEDCORD_TELEMETRY', value);

        expect(consent().sends()).toBe(false);
    });

    it.each(['1', 'true', 'anything'])('turns off with DO_NOT_TRACK=%s', (value) => {
        consent().answer(true);
        vi.stubEnv('DO_NOT_TRACK', value);

        expect(consent().reason()).toBe('doNotTrack');
    });

    it.each(['', '0', 'false', 'no', 'off'])('treats DO_NOT_TRACK=%j as unset', (value) => {
        consent().answer(true);
        vi.stubEnv('DO_NOT_TRACK', value);

        expect(consent().sends()).toBe(true);
    });

    it("honors a newer CLI's saved decline, and neither asks nor sends for a newer CLI's yes", async () => {
        await storedAnswer({ status: 'declined', version: 99 });
        expect([consent().reason(), consent().asking()]).toEqual(['declined', 'none']);

        await storedAnswer({ status: 'accepted', version: 99, machineId: crypto.randomUUID() });
        expect([consent().sends(), consent().asking()]).toEqual([false, 'none']);
    });

    it('turns off in a project whose config sets telemetry to false, unless the shell turns it on', () => {
        consent().answer(true);
        const inProject = consent();
        inProject.turnOffForProject();
        expect(inProject.reason()).toBe('projectOff');

        vi.stubEnv('SEEDCORD_TELEMETRY', '1');
        Envapter.useSource(new FileSource());
        expect(inProject.sends()).toBe(true);
    });

    it('treats a yes to an older consent version as no answer', async () => {
        await storedAnswer({ status: 'accepted', version: 0, machineId: crypto.randomUUID() });

        expect(consent().sends()).toBe(false);
        expect(consent().asking()).toBe('prompt');
    });

    it.each([
        ['without a machine id', { status: 'accepted', version: 1 }],
        ['with a machine id that is not a UUID', { status: 'accepted', version: 1, machineId: 'abc' }]
    ])('treats a consent file %s as no answer', async (_, contents) => {
        await storedAnswer(contents);

        expect(consent().reason()).toBe('unanswered');
    });

    it('shows the note once on a machine that never answered', () => {
        expect(consent().asking()).toBe('note');

        consent().noted();

        expect(consent().asking()).toBe('none');
    });

    it("doesn't ask once the current version is answered", () => {
        consent().answer(false);

        expect(consent().asking()).toBe('none');
    });

    it.each([
        ['without a terminal', () => (process.stdout.isTTY = false)],
        ['in CI', () => vi.stubEnv('CI', '1')],
        ['under a coding agent', () => vi.stubEnv('AI_AGENT', 'claude')],
        ['with SEEDCORD_TELEMETRY set', () => vi.stubEnv('SEEDCORD_TELEMETRY', '0')],
        ['with DO_NOT_TRACK=1', () => vi.stubEnv('DO_NOT_TRACK', '1')]
    ])("doesn't ask %s", (_, arrange) => {
        arrange();

        expect(consent().asking()).toBe('none');
    });
});
