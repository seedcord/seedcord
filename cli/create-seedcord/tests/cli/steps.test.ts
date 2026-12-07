import { describe, expect, it, vi } from 'vite-plus/test';

import { recordingFailures } from '#cli/steps';

import type { StepUi } from '#cli/steps';

const plain: StepUi = { run: (_label, work) => work(), skip: () => undefined };

describe('recordingFailures', () => {
    it('records the error of a failed step and still throws it', async () => {
        const record = vi.fn<(error: unknown) => void>();
        const failure = new Error('install failed');

        await expect(recordingFailures(plain, record).run('deps', () => Promise.reject(failure))).rejects.toBe(failure);

        expect(record).toHaveBeenCalledWith(failure);
    });
});
