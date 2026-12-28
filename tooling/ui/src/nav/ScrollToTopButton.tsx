'use client';

import { cn } from 'cn';
import { ArrowUp } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { tw } from '#src/lib/tw';
import { PosterButton } from '#src/poster/PosterButton';
import { Button } from '#src/primitives/Button';

import type { ReactElement } from 'react';

type JumpVariant = 'floating' | 'inline' | 'poster';

export interface ScrollToTopButtonProps {
    /**
     * `floating` hovers over the page. `inline` matches a labelled toolbar row such as CopyPageButton.
     * `poster` hovers over a poster site as a PosterButton, from the `md` breakpoint up.
     */
    variant?: JumpVariant;
    className?: string;
}

const LABEL = 'Jump to top';

const VIEWPORT_THRESHOLD_MULTIPLIER = 0.4;
const MIN_SCROLL_THRESHOLD = 180;
const MAX_SCROLL_THRESHOLD = 520;

function scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function useScrolledPast(onFrame?: () => void): boolean {
    const [scrolledPast, setScrolledPast] = useState(false);
    const frameWork = useEffectEvent(() => {
        const threshold = Math.min(
            MAX_SCROLL_THRESHOLD,
            Math.max(MIN_SCROLL_THRESHOLD, window.innerHeight * VIEWPORT_THRESHOLD_MULTIPLIER)
        );
        setScrolledPast(window.scrollY > threshold);
        onFrame?.();
    });

    useEffect(() => {
        let frame = 0;
        const run = (): void => {
            frame = 0;
            frameWork();
        };
        // the browser can send several scroll events in one frame
        const schedule = (): void => {
            if (frame === 0) frame = requestAnimationFrame(run);
        };
        run();
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule, { passive: true });
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('scroll', schedule);
            window.removeEventListener('resize', schedule);
        };
    }, []);

    return scrolledPast;
}

function shownClasses(visible: boolean): string {
    return visible
        ? tw`pointer-events-auto transform-[translate3d(0,0,0)] opacity-100`
        : tw`pointer-events-none transform-[translate3d(0,16px,0)] opacity-0`;
}

function behindIsInk(wrapper: HTMLElement, box: DOMRect): boolean {
    const behind = document
        .elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        .find((element) => !wrapper.contains(element));
    return behind?.closest('[data-ground]')?.getAttribute('data-ground') === 'ink';
}

// the variables go on the wrapper because PosterButton draws the block as the button's sibling
const POSTER_TONES = {
    light: { wrapper: '', face: '' },
    ink: {
        wrapper: tw`[--poster-rule:var(--poster-rule-pith)] [--poster-socket:var(--poster-socket-pith)]`,
        face: tw`bg-(--poster-chip) text-(--pith)`
    }
} as const;

type JumpProps = Pick<ScrollToTopButtonProps, 'className'>;

function PosterJump({ className }: JumpProps): ReactElement {
    const button = useRef<HTMLButtonElement>(null);
    const [onInk, setOnInk] = useState(false);
    const visible = useScrolledPast(() => {
        const wrapper = button.current?.parentElement;
        if (!wrapper) return;
        const box = wrapper.getBoundingClientRect();
        const hiddenOnPhone = box.width === 0;
        if (hiddenOnPhone) return;
        setOnInk(behindIsInk(wrapper, box));
    });

    const tone = POSTER_TONES[onInk ? 'ink' : 'light'];
    return (
        <PosterButton
            variant="outline"
            size="icon"
            wrapperClassName={cn(
                // phones skip it because a quick swipe already gets back to the top there
                'fixed right-(--poster-jump-inset) bottom-(--poster-jump-inset) z-50 transition-[opacity,transform] duration-300 max-md:hidden',
                tone.wrapper,
                shownClasses(visible),
                className
            )}
            className={tone.face}
        >
            <button ref={button} type="button" onClick={scrollToTop} aria-label={LABEL}>
                <ArrowUp className={cn('size-5')} aria-hidden />
            </button>
        </PosterButton>
    );
}

function InlineJump({ className }: JumpProps): ReactElement {
    return (
        <Button
            variant="ghost"
            size="sm"
            onClick={scrollToTop}
            className={cn('text-subtle shrink-0 gap-2 hover:text-(--text)', className)}
        >
            <ArrowUp size={16} aria-hidden className={cn('shrink-0')} />
            {LABEL}
        </Button>
    );
}

function FloatingJump({ className }: JumpProps): ReactElement {
    const visible = useScrolledPast();
    return (
        <Button
            variant="ghost"
            size="icon"
            onClick={scrollToTop}
            aria-label={LABEL}
            className={cn(
                // both backgrounds are opaque. body text shows through the --surface-* family
                'border-border/80 shadow-soft z-50 border bg-(--bg-popover) text-(--text) transition-all duration-300 hover:-translate-y-1 hover:border-(--border-accent-a-subtle) hover:bg-(--bg-accent-a-moderate)',
                // a page clears this with pb-(--jump-clearance)
                'fixed bottom-(--jump-bottom) size-(--jump-size)',
                shownClasses(visible),
                className
            )}
        >
            <ArrowUp className={cn('size-5')} aria-hidden />
        </Button>
    );
}

const JUMPS = { floating: FloatingJump, inline: InlineJump, poster: PosterJump } satisfies Record<
    JumpVariant,
    (props: JumpProps) => ReactElement
>;

export function ScrollToTopButton({ variant = 'floating', ...props }: ScrollToTopButtonProps): ReactElement {
    const Jump = JUMPS[variant];
    return <Jump {...props} />;
}
