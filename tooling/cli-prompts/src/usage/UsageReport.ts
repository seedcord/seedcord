import { releaseSites } from '@seedcord/brand';
import { isSeedcordError, SeedcordErrorCode } from '@seedcord/errors';
import { Converters, Envapter } from 'envapt';
import { omit } from 'es-toolkit';

import { userAgentName } from '#src/userAgentName';

import { ranBy } from './ranBy';
import { MAX_CODES_PER_RUN, MAX_DURATION_MS } from './usageFields';

import type { UsageConsent } from './UsageConsent';
import type { UsageEvent } from './usageEvent';
import type { UsageCommand } from './usageFields';

export type ProjectFacts = Pick<UsageEvent, 'transport' | 'runtime' | 'plugins'>;

// wrangler waits the same 1s before it exits
const SEND_TIMEOUT_MS = 1000;
const JSON_INDENT = 2;

export function formatEvent(event: Partial<UsageEvent>): string {
    return JSON.stringify(event, null, JSON_INDENT);
}

// workerd sends the bot's error to the CLI as text. The CLI rebuilds it as a plain Error that keeps the code but fails isSeedcordError()
function seedcordCodeOf(error: unknown): number | undefined {
    if (isSeedcordError(error)) return error.code;
    if (!Error.isError(error) || !('code' in error) || typeof error.code !== 'number') return undefined;
    return error.code in SeedcordErrorCode ? error.code : undefined;
}

export interface UsageReportOptions {
    readonly command: UsageCommand;
    readonly version: string;
    readonly endpoint?: string;
}

const UNKNOWN_PROJECT: ProjectFacts = { transport: null, runtime: null, plugins: [] };

export class UsageReport {
    private readonly started = performance.now();
    private untimedMs = 0;
    private readonly codes = new Set<number>();
    private project: ProjectFacts | undefined;
    private readonly command: UsageCommand;
    private readonly version: string;
    private readonly endpoint: string;

    constructor({ command, version, endpoint = releaseSites(version).telemetry }: UsageReportOptions) {
        this.command = command;
        this.version = version;
        this.endpoint = endpoint;
    }

    public recordError(error: unknown): void {
        const code = seedcordCodeOf(error);
        if (code !== undefined) this.codes.add(code);
    }

    public describeProject(facts: ProjectFacts): void {
        this.project = facts;
    }

    // the duration measures the command. A person can read a prompt for a minute while the command takes 50ms
    public async untimed<Result>(task: () => Promise<Result>): Promise<Result> {
        const from = performance.now();
        try {
            return await task();
        } finally {
            this.untimedMs += performance.now() - from;
        }
    }

    // showing the project fields as null would understate what gets sent. The seedcord CLI asks before the config loads
    public preview(): Partial<UsageEvent> {
        const event = this.event(null);
        return this.project === undefined ? omit(event, ['transport', 'runtime', 'plugins']) : event;
    }

    public event(machineId: string | null): UsageEvent {
        return {
            command: this.command,
            version: this.version,
            node: process.versions.node,
            bun: process.versions.bun ?? null,
            os: process.platform,
            packageManager: userAgentName(),
            ranBy: ranBy(),
            // a dev session can run for days. The Worker refuses a duration over 24 hours
            durationMs: Math.min(Math.round(performance.now() - this.started - this.untimedMs), MAX_DURATION_MS),
            // the Worker refuses a longer list. The first errors in a run usually cause the later ones
            errorCodes: this.codes.values().take(MAX_CODES_PER_RUN).toArray(),
            ...(this.project ?? UNKNOWN_PROJECT),
            machineId
        };
    }

    public async finish(consent: UsageConsent): Promise<void> {
        const event = this.event(consent.machineId);
        if (Envapter.getAs('SEEDCORD_TELEMETRY_DEBUG', Converters.Boolean, false)) {
            process.stderr.write(`${formatEvent(event)}\n`);
            return;
        }
        if (!consent.sends()) return;
        try {
            await fetch(this.endpoint, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(event),
                signal: AbortSignal.timeout(SEND_TIMEOUT_MS)
            });
        } catch {
            // fetch throws if the machine is offline or the 1s timeout passes.
            // we shouldn't rethrow here as the telemetry is optional and should
            // not affect the command's success
        }
    }
}
