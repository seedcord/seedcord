import { paint } from '@seedcord/errors';

import { ui } from '#ui/palette';

import { CHANGE_NEEDS } from './changeNeeds';

import type { DevState } from './DevStore';
import type { TextProps } from 'ink';

export type DevPhase = 'starting' | 'running' | 'disconnected' | 'error' | 'quitting';

export function isSessionLive(phase: DevPhase): boolean {
    return phase === 'running';
}

// the live dot blinks in these phases because the bot is up and logging
export function isStreaming(phase: DevPhase): boolean {
    return phase === 'starting' || phase === 'running';
}

// spinner runs once, arc loops
type PhaseGlyph = 'spinner' | 'arc' | 'static';

export interface PhaseMeta {
    readonly label: string;
    readonly icon: string;
    readonly color: NonNullable<TextProps['color']>;
    readonly kind: PhaseGlyph;
}

export const PHASE_META = {
    starting: { label: 'starting', icon: '◐', color: ui.accent, kind: 'spinner' },
    running: { label: 'running', icon: '●', color: ui.good, kind: 'arc' },
    disconnected: { label: 'offline', icon: '○', color: ui.muted, kind: 'static' },
    error: { label: 'error', icon: paint.cross, color: ui.bad, kind: 'static' },
    quitting: { label: 'quitting', icon: '◐', color: ui.muted, kind: 'spinner' }
} as const satisfies Record<DevPhase, PhaseMeta>;

export function badgeOf({ phase, changeNeeds }: Pick<DevState, 'phase' | 'changeNeeds'>): PhaseMeta {
    if (phase !== 'running' || changeNeeds === null) return PHASE_META[phase];
    return { label: CHANGE_NEEDS[changeNeeds].title.toLowerCase(), icon: '◆', color: ui.warn, kind: 'static' };
}
