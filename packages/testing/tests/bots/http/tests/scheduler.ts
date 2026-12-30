// justified: only Workers have this global, and the types here are for Node
export const { scheduler } = globalThis as {
    scheduler?: { wait(ms: number, options?: { signal: AbortSignal }): Promise<void> };
};
