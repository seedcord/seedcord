const SWEEP_GAP_MS = 60 * 1000;

// drivers sweep on access because a timer in global scope throws on workers
export class SweepThrottle {
    private last = Date.now();

    public due(now: number): boolean {
        if (now - this.last < SWEEP_GAP_MS) return false;
        this.last = now;
        return true;
    }
}
