import { isCI, isInteractive, isPlainObject } from '@seedcord/utils/internal';
import { Converters, Envapter } from 'envapt';

import { ranBy } from './ranBy';
import { UUID } from './usageFields';

import type { StateFile, StateFolder } from '#src/StateFolder';

// bump this when the fields change. the CLI then asks again on every machine with an older answer
const CONSENT_VERSION = 1;

type Answer = { status: 'declined'; version: number } | { status: 'accepted'; version: number; machineId: string };

type StoredConsent = { status: 'noted' } | Answer;

// 'note' prints how to opt in and never waits. 'prompt' shows the full question
export type Ask = 'prompt' | 'note';

function parseConsent(raw: unknown): StoredConsent | undefined {
    if (!isPlainObject(raw)) return undefined;
    if (raw.status === 'noted') return { status: 'noted' };
    if (typeof raw.version !== 'number') return undefined;
    if (raw.status === 'declined') return { status: 'declined', version: raw.version };
    if (raw.status !== 'accepted' || typeof raw.machineId !== 'string' || !UUID.test(raw.machineId)) return undefined;
    return { status: 'accepted', version: raw.version, machineId: raw.machineId };
}

// if this misreads DO_NOT_TRACK=true, the CLI sends data after the person turned it off
function doNotTrack(): boolean {
    return Envapter.has('DO_NOT_TRACK') && Envapter.getAs('DO_NOT_TRACK', Converters.Boolean) !== false;
}

// a typo like SEEDCORD_TELEMETRY=disable counts as off
function shellSwitch(): 'shellOn' | 'shellOff' | undefined {
    if (!Envapter.has('SEEDCORD_TELEMETRY')) return undefined;
    return Envapter.getAs('SEEDCORD_TELEMETRY', Converters.Boolean) === true ? 'shellOn' : 'shellOff';
}

const consentFile: StateFile<StoredConsent | undefined> = {
    name: 'telemetry.json',
    defaults: undefined,
    parse: parseConsent,
    serialize: (consent) => consent
};

export type ConsentReason =
    | 'doNotTrack'
    | 'shellOff'
    | 'shellOn'
    | 'projectOff'
    | 'accepted'
    | 'declined'
    | 'unanswered';

const SHELL_REASONS: ReadonlySet<ConsentReason> = new Set(['doNotTrack', 'shellOff', 'shellOn']);

export class UsageConsent {
    private stored: StoredConsent | undefined;
    private isProjectOff = false;

    constructor(private readonly folder: StateFolder) {
        this.stored = folder.read(consentFile);
    }

    // dev reads the config again on each change. If someone sets telemetry back to true, this has to clear
    public applyProjectSetting(telemetry: boolean): void {
        this.isProjectOff = !telemetry;
    }

    // someone can run `seedcord telemetry disable` in another terminal during a long dev session.
    // the CLI reads the saved answer again only if it is a yes. If saving a decline failed, it keeps the decline in memory
    public refresh(): void {
        if (this.stored?.status === 'accepted') this.stored = this.folder.read(consentFile);
    }

    public reason(): ConsentReason {
        if (doNotTrack()) return 'doNotTrack';
        const shell = shellSwitch();
        if (shell !== undefined) return shell;
        if (this.isProjectOff) return 'projectOff';
        return this.current?.status ?? 'unanswered';
    }

    public sends(): boolean {
        const reason = this.reason();
        return reason === 'shellOn' || reason === 'accepted';
    }

    public get machineId(): string | null {
        // a fresh CI container would make a new id every run
        if (isCI() || this.current?.status !== 'accepted') return null;
        return this.current.machineId;
    }

    public asking(first: Ask): Ask | 'none' {
        if (SHELL_REASONS.has(this.reason()) || !isInteractive() || ranBy() === 'agent') return 'none';
        if (this.stored === undefined) return first;
        // the note only said how to opt in. create-seedcord still prompts on a machine that showed it
        if (this.stored.status === 'noted') return first === 'prompt' ? 'prompt' : 'none';
        // answer() would save the older version over a newer CLI's answer. Then the two CLIs would keep asking
        return this.stored.version < CONSENT_VERSION ? 'prompt' : 'none';
    }

    public answer(accepted: boolean): void {
        if (!accepted) {
            // the next run would send if it read the old yes. After remove(), the CLI treats the question as unanswered and doesn't send
            if (!this.save({ status: 'declined', version: CONSENT_VERSION })) this.folder.remove(consentFile);
            return;
        }
        const machineId = this.stored?.status === 'accepted' ? this.stored.machineId : crypto.randomUUID();
        this.save({ status: 'accepted', version: CONSENT_VERSION, machineId });
    }

    public noted(): void {
        if (this.stored === undefined) this.save({ status: 'noted' });
    }

    private save(consent: StoredConsent): boolean {
        this.stored = consent;
        return this.folder.write(consentFile, consent);
    }

    // the CLI honors a decline from any version. A yes applies only to the fields of the version it was given for
    private get current(): Answer | undefined {
        if (this.stored === undefined || this.stored.status === 'noted') return undefined;
        if (this.stored.status === 'declined') return this.stored;
        return this.stored.version === CONSENT_VERSION ? this.stored : undefined;
    }
}
