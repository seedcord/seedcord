import React from 'react';

import { plural } from '#core/format';
import { ChangeNeedsCard } from '#ui/components/ChangeNeedsCard';
import { CommandRefreshPrompt } from '#ui/components/CommandRefreshPrompt';
import { ConfirmCard } from '#ui/components/ConfirmCard';
import { ErrorDisplay } from '#ui/components/ErrorDisplay';
import { TunnelOpeningCard } from '#ui/components/TunnelOpeningCard';
import { CONFIRMS, confirmKeyLabel } from '#ui/confirms';
import { pressFor, recoveryFor } from '#ui/stores/changeNeeds';

import type { TunnelPhase, TunnelStatus } from '#commands/dev/tunnel/TunnelCoordinator';
import type { Confirmable } from '#ui/confirms';
import type { ChangeNeeds } from '#ui/stores/changeNeeds';
import type { DevState } from '#ui/stores/DevStore';
import type { ReactElement } from 'react';

type NoticeKey = `confirm:${Confirmable}` | `change:${ChangeNeeds}` | 'commands' | 'error' | 'tunnel';

export interface Notice {
    readonly key: NoticeKey;
    /** Description shown on the status line's left side. */
    readonly summary: string;
    /** What to press. */
    readonly action: string;
    readonly card: ReactElement;
}

function openingPhase(status: TunnelStatus | null): TunnelPhase | null {
    return status === null || status === 'live' || status === 'lost' ? null : status;
}

/** Every pending notice, ranked with the one that blocks a decision first. */
export function noticesOf(state: DevState): readonly Notice[] {
    const notices: Notice[] = [];

    if (state.pendingConfirm) {
        notices.push({
            key: `confirm:${state.pendingConfirm}`,
            summary: CONFIRMS[state.pendingConfirm].title,
            action: `press ${confirmKeyLabel(state.pendingConfirm)} again`,
            card: <ConfirmCard confirm={state.pendingConfirm} />
        });
    }

    if (state.commandUpdatePrompt) {
        const count = state.commandUpdatePrompt.length;
        notices.push({
            key: 'commands',
            summary: `${plural(count, 'command')} updated`,
            action: 'refresh? y/n',
            card: <CommandRefreshPrompt files={[...state.commandUpdatePrompt]} />
        });
    }

    if (state.error) {
        notices.push({
            key: 'error',
            summary: state.error.message, // status line only has room for one line
            action: pressFor(recoveryFor(state.changeNeeds)),
            card: <ErrorDisplay error={state.error} />
        });
    }

    if (state.changeNeeds) {
        notices.push({
            key: `change:${state.changeNeeds}`,
            summary: '',
            action: pressFor(state.changeNeeds),
            card: <ChangeNeedsCard needs={state.changeNeeds} />
        });
    }

    const phase = openingPhase(state.tunnel);
    if (phase) {
        notices.push({
            key: 'tunnel',
            summary: 'Setting up your interactions endpoint',
            action: 'hold on',
            card: <TunnelOpeningCard phase={phase} />
        });
    }

    return notices;
}
