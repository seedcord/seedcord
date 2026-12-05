import { paint } from '@seedcord/errors';

import { ui } from '#ui/palette';

import type { TextProps } from 'ink';

export type DevPhase =
    | 'starting'
    | 'running'
    | 'restart-required'
    | 'quit-required'
    | 'disconnected'
    | 'error'
    | 'quitting';

// the bot runs old code in these two until a restart or a quit
const STALE_PHASES: ReadonlySet<DevPhase> = new Set(['restart-required', 'quit-required']);

export function isSessionLive(phase: DevPhase): boolean {
    return phase === 'running' || STALE_PHASES.has(phase);
}

// the live dot blinks in these phases because the bot is up and logging
export function isStreaming(phase: DevPhase): boolean {
    return phase === 'starting' || isSessionLive(phase);
}

// spinner runs once, arc loops
type PhaseGlyph = 'spinner' | 'arc' | 'static';

export interface PhaseMeta {
    readonly label: string;
    readonly icon: string;
    readonly color: TextProps['color'];
    readonly kind: PhaseGlyph;
}

export const PHASE_META = {
    starting: { label: 'starting', icon: '◐', color: ui.accent, kind: 'spinner' },
    running: { label: 'running', icon: '●', color: ui.good, kind: 'arc' },
    'restart-required': { label: 'restart required', icon: '◆', color: ui.warn, kind: 'static' },
    'quit-required': { label: 'quit required', icon: '◆', color: ui.warn, kind: 'static' },
    disconnected: { label: 'offline', icon: '○', color: ui.muted, kind: 'static' },
    error: { label: 'error', icon: paint.cross, color: ui.bad, kind: 'static' },
    quitting: { label: 'quitting', icon: '◐', color: ui.muted, kind: 'spinner' }
} as const satisfies Record<DevPhase, PhaseMeta>;
