export const STEP_LABELS = ['files', 'deps', 'format', 'types', 'git'] as const;

export type StepLabel = (typeof STEP_LABELS)[number];

export interface StepUi {
    run: <Ret>(label: StepLabel, work: () => Promise<Ret>) => Promise<Ret>;
    skip: (label: StepLabel) => void;
}

// the scaffold doesn't rethrow a failed step's error. Without this, the error code never reaches the usage event
export function recordingFailures(steps: StepUi, record: (error: unknown) => void): StepUi {
    return {
        run: async (label, work) => {
            try {
                return await steps.run(label, work);
            } catch (error: unknown) {
                record(error);
                throw error;
            }
        },
        skip: (label) => steps.skip(label)
    };
}
