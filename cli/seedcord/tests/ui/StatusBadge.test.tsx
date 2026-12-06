import { settled } from '@seedcord/cli-prompts/testing';
import React, { useEffect, useState } from 'react';
import { describe, expect, it } from 'vite-plus/test';

import { StatusBadge } from '#ui/components/StatusBadge';

import { renderAt } from './renderAt';

import type { DevPhase } from '#ui/stores/devPhase';
import type { ReactElement } from 'react';

const SIZE = { rows: 24, columns: 80 };

// at 520ms balloon2 is on frame 4. a leftover toggle4 glyph shows from there on because toggle4 stops at frame 3
const PAST_TOGGLE4 = 520;

const TOGGLE4_FRAMES = ['■', '□', '▪', '▫'];

const RUNNING = { phase: 'running', changeNeeds: null } as const;

function Flipping(): ReactElement {
    const [phase, setPhase] = useState<DevPhase>('starting');

    useEffect(() => {
        const timer = setTimeout(() => setPhase('running'), PAST_TOGGLE4);
        return () => clearTimeout(timer);
    }, []);

    return <StatusBadge state={{ phase, changeNeeds: null }} />;
}

describe('StatusBadge', () => {
    it('keeps a glyph when the phase swaps one spinner for a shorter one', async () => {
        const { lastFrame, unmount } = renderAt(<Flipping />, SIZE);

        await settled(() => {
            expect(lastFrame()).toContain('running');
        });
        await settled(() => {
            expect(TOGGLE4_FRAMES.some((frame) => lastFrame().includes(frame))).toBe(true);
        });

        unmount();
    });

    it('shows a pending quit in place of running', async () => {
        const { lastFrame, unmount } = renderAt(<StatusBadge state={{ ...RUNNING, changeNeeds: 'quit' }} />, SIZE);

        await settled(() => expect(lastFrame()).toContain('quit required'));

        unmount();
    });

    it('holds the phase icon while running with animation off', async () => {
        const { lastFrame, unmount } = renderAt(<StatusBadge state={RUNNING} animate={false} />, SIZE);

        await settled(() => {
            expect(lastFrame()).toContain('●');
            expect(TOGGLE4_FRAMES.some((frame) => lastFrame().includes(frame))).toBe(false);
        });

        unmount();
    });

    it('holds the live dot lit with animation off', async () => {
        const { lastFrame, unmount } = renderAt(<StatusBadge state={RUNNING} glyph="live" animate={false} />, SIZE);

        await settled(() => expect(lastFrame()).toContain('●'));

        unmount();
    });
});
