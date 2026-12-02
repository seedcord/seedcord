'use client';

import { cn } from '@seedcord/ui';
import { useLayoutEffect, useRef, useState } from 'react';

import { useWatched } from '#lib/useWatched';

import type { ReactNode } from 'react';

const GLIDE_MS = 300;
// BRAKE slows the strip at a steady rate from full speed to a stop. SPEED_UP does the same in reverse.
// the hand-off doesn't jolt because each one moves at the strip's full speed at its fast end
const BRAKE = 'cubic-bezier(0.333, 0.667, 0.667, 1)';
const SPEED_UP = 'cubic-bezier(0.333, 0, 0.667, 0.333)';

type Motion = 'running' | 'braking' | 'speeding-up';

function railOffset(rail: HTMLElement): number {
    return new DOMMatrix(getComputedStyle(rail).transform).m41;
}

// in Chrome the running strip cost about 11% of a core
export function MarqueeStrip({ children }: { children: ReactNode }): ReactNode {
    const strip = useRef<HTMLDivElement>(null);
    const rail = useRef<HTMLDivElement>(null);
    const glide = useRef<Animation | null>(null);
    const watched = useWatched(strip);
    const [motion, setMotion] = useState<Motion>('running');

    // the slow down and speed up play on the rail because Safari jumps when a running animation's
    // playbackRate changes every frame. the CSS animation only ever runs at full speed or pauses
    useLayoutEffect(() => {
        // getAnimations() comes back empty under reduced motion
        const [slide] = strip.current?.getAnimations() ?? [];
        if (!slide || !strip.current || !rail.current) return;
        const pxPerMs = strip.current.scrollWidth / 2 / Number(slide.effect?.getComputedTiming().duration);
        const from = railOffset(rail.current);
        glide.current?.cancel();
        glide.current = null;

        if (motion === 'running') {
            // the rail resets to 0 here. without this the strip would snap back by the distance it glided
            slide.currentTime = Number(slide.currentTime) - from / pxPerMs;
            return;
        }
        const distance = (pxPerMs * GLIDE_MS) / 2;
        glide.current = rail.current.animate(
            [{ transform: `translateX(${from}px)` }, { transform: `translateX(${from - distance}px)` }],
            { duration: GLIDE_MS, easing: motion === 'braking' ? BRAKE : SPEED_UP, fill: 'forwards' }
        );
        if (motion === 'speeding-up') glide.current.onfinish = () => setMotion('running');
    }, [motion]);

    // braking a paused strip would slide it from a standstill. under reduced motion the strip doesn't
    // animate, and a brake there would never finish a glide to set it back to running
    const brake = (): void => {
        if (watched && strip.current?.getAnimations().length) setMotion('braking');
    };
    const resume = (): void => setMotion((current) => (current === 'running' ? current : 'speeding-up'));

    return (
        <div
            ref={rail}
            onPointerEnter={(event) => event.pointerType !== 'touch' && brake()}
            onPointerLeave={(event) => event.pointerType !== 'touch' && resume()}
            // a tap toggles it because the browser sends enter and leave around every tap
            onPointerUp={(event) => {
                if (event.pointerType !== 'touch') return;
                if (motion === 'running') brake();
                else resume();
            }}
            className={cn('flex w-max')}
        >
            <div
                ref={strip}
                style={{ animationPlayState: watched && motion === 'running' ? 'running' : 'paused' }}
                className={cn('marquee-anim font-mono-code flex w-max py-2.5 text-sm font-semibold')}
            >
                {children}
            </div>
        </div>
    );
}
