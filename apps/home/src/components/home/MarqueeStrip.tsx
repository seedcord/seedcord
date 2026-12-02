'use client';

import { cn } from '@seedcord/ui';
import { useRef } from 'react';

import { useWatched } from '#lib/useWatched';

import type { ReactNode } from 'react';

// in Chrome the running strip cost about 11% of a core
export function MarqueeStrip({ children }: { children: ReactNode }): ReactNode {
    const strip = useRef<HTMLDivElement>(null);
    const watched = useWatched(strip);

    return (
        <div
            ref={strip}
            style={{ animationPlayState: watched ? 'running' : 'paused' }}
            className={cn('marquee-anim font-mono-code flex w-max py-2.5 text-sm font-semibold')}
        >
            {children}
        </div>
    );
}
