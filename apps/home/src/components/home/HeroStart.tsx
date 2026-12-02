'use client';

import { SegmentedControl, cn } from '@seedcord/ui';
import { easeOutStrong } from '@seedcord/ui/lib/motion';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { CopyCommand, SWAP_SECONDS } from '#components/ui/CopyCommand';
import { NEW_BOT_PROMPT, PORT_PROMPT } from '#lib/agentPrompts';
import { useWatched } from '#lib/useWatched';

import type { SwapDirection } from '#components/ui/CopyCommand';
import type { ReactNode } from 'react';

// the terminal tab cycles these so bun, yarn and npm users can see their command works too
const NEXT_MANAGER = { pnpm: 'bun', bun: 'yarn', yarn: 'npm', npm: 'pnpm' } as const;
type PackageManager = keyof typeof NEXT_MANAGER;
const CYCLE_MS = 2 * 1000;

const STARTS = {
    terminal: { command: (manager: PackageManager) => `${manager} create seedcord`, label: undefined },
    agent: { command: () => NEW_BOT_PROMPT, label: 'copy prompt for your agent' },
    port: { command: () => PORT_PROMPT, label: 'copy prompt to port a discord.js bot' }
} as const;

type Start = keyof typeof STARTS;

const MODES = [
    { value: 'terminal', label: 'terminal' },
    { value: 'agent', label: 'agent' },
    { value: 'port', label: 'port' }
] as const satisfies readonly { value: Start; label: string }[];

function tabIndex(start: Start): number {
    return MODES.findIndex((mode) => mode.value === start);
}

function ManagerDial({ manager }: { manager: PackageManager }): ReactNode {
    return (
        <span className={cn('relative inline-flex overflow-hidden')}>
            <AnimatePresence initial={false} mode="popLayout">
                <m.span
                    key={manager}
                    initial={{ y: '-100%', opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: '100%', opacity: 0 }}
                    transition={{ duration: SWAP_SECONDS, ease: easeOutStrong }}
                    className={cn('inline-block')}
                >
                    {manager}
                </m.span>
            </AnimatePresence>
        </span>
    );
}

interface StartState {
    start: Start;
    manager: PackageManager;
    direction: SwapDirection;
}

export function HeroStart(): ReactNode {
    const [{ start, manager, direction }, setState] = useState<StartState>({
        start: 'terminal',
        manager: 'pnpm',
        direction: 1
    });
    // refs keep hover and focus out of the effect's deps. a dep change would restart the timer and break the rhythm
    const held = useRef({ hovered: false, focused: false });
    const chip = useRef<HTMLDivElement>(null);
    const watched = useWatched(chip);
    const reducedMotion = useReducedMotion();
    const { command, label } = STARTS[start];
    const terminal = start === 'terminal';

    const cycling = terminal && watched && reducedMotion !== true;
    useEffect(() => {
        if (!cycling) return;
        const timer = setInterval(() => {
            // skip a tick on hover and focus. otherwise the command can change right as someone clicks copy
            if (held.current.hovered || held.current.focused) return;
            setState((state) => ({ ...state, manager: NEXT_MANAGER[state.manager] }));
        }, CYCLE_MS);
        return () => clearInterval(timer);
    }, [cycling]);

    const select = (next: Start): void => {
        setState((state) => ({ ...state, start: next, direction: tabIndex(next) > tabIndex(start) ? 1 : -1 }));
    };

    return (
        // ml-1 matches the poster button's 4px rest translate, aligning the chip with the button face
        <div className={cn('mt-7 ml-1')}>
            <SegmentedControl
                options={MODES}
                value={start}
                onChange={select}
                variant="underline"
                aria-label="How to start"
                className={cn('mb-3')}
            />
            <div
                ref={chip}
                // a full-width wrapper would pause the dial for a pointer anywhere along the row
                className={cn('w-fit')}
                onPointerEnter={() => (held.current.hovered = true)}
                onPointerLeave={() => (held.current.hovered = false)}
                onFocus={() => (held.current.focused = true)}
                onBlur={() => (held.current.focused = false)}
            >
                <CopyCommand
                    command={command(manager)}
                    swapKey={start}
                    {...(terminal && {
                        display: (
                            <>
                                <ManagerDial manager={manager} /> create seedcord
                            </>
                        )
                    })}
                    direction={direction}
                    {...(label !== undefined && { label })}
                />
            </div>
        </div>
    );
}
